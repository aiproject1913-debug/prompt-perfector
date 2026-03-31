"""
SummaryApp/views.py
Django backend views - replaces all Supabase functionality.
Handles: auth, prompt history, collections, profiles, prompt generation, AI chat.
"""

import json
import re
import uuid
import hashlib
from datetime import datetime, timedelta

import nltk
import pymysql
from django.http import JsonResponse, StreamingHttpResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST, require_GET

# Optional: HuggingFace transformers for local AI
# from transformers import pipeline
# summarizer = pipeline("summarization", model="facebook/bart-large-cnn")

# ─── DB CONNECTION ────────────────────────────────────────────────────────────

def get_db():
    return pymysql.connect(
        host="localhost",
        user="root",
        password="",          # ← change to your MySQL password
        database="summary",
        charset="utf8mb4",
        cursorclass=pymysql.cursors.DictCursor,
    )


# ─── SESSION HELPER ───────────────────────────────────────────────────────────

def get_user_from_token(request):
    """Extract user_id from Authorization header token."""
    auth = request.headers.get("Authorization", "")
    token = auth.replace("Bearer ", "").strip()
    if not token:
        return None
    db = get_db()
    try:
        with db.cursor() as cur:
            cur.execute(
                "SELECT user_id FROM sessions WHERE token=%s AND expires_at > NOW()",
                (token,)
            )
            row = cur.fetchone()
            return row["user_id"] if row else None
    finally:
        db.close()


def require_auth(fn):
    """Decorator: return 401 if no valid session token."""
    def wrapper(request, *args, **kwargs):
        user_id = get_user_from_token(request)
        if not user_id:
            return JsonResponse({"error": "Unauthorized"}, status=401)
        request.user_id = user_id
        return fn(request, *args, **kwargs)
    wrapper.__name__ = fn.__name__
    return wrapper


# ─── AUTH VIEWS ───────────────────────────────────────────────────────────────

@csrf_exempt
@require_POST
def signup(request):
    """POST /api/auth/signup  {email, password, display_name}"""
    data = json.loads(request.body)
    email = data.get("email", "").strip().lower()
    password = data.get("password", "")
    display_name = data.get("display_name", email)

    if not email or not password:
        return JsonResponse({"error": "Email and password required"}, status=400)

    pw_hash = hashlib.sha256(password.encode()).hexdigest()
    user_id = str(uuid.uuid4())
    db = get_db()
    try:
        with db.cursor() as cur:
            cur.execute("SELECT id FROM users WHERE email=%s", (email,))
            if cur.fetchone():
                return JsonResponse({"error": "Email already registered"}, status=400)
            cur.execute(
                "INSERT INTO users (id, email, password_hash) VALUES (%s, %s, %s)",
                (user_id, email, pw_hash)
            )
            cur.execute(
                "INSERT INTO profiles (user_id, display_name) VALUES (%s, %s)",
                (user_id, display_name)
            )
        db.commit()
        token = _create_session(db, user_id)
        return JsonResponse({"token": token, "user": {"id": user_id, "email": email}})
    finally:
        db.close()


@csrf_exempt
@require_POST
def login(request):
    """POST /api/auth/login  {email, password}"""
    data = json.loads(request.body)
    email = data.get("email", "").strip().lower()
    password = data.get("password", "")
    pw_hash = hashlib.sha256(password.encode()).hexdigest()

    db = get_db()
    try:
        with db.cursor() as cur:
            cur.execute("SELECT id, email FROM users WHERE email=%s AND password_hash=%s", (email, pw_hash))
            user = cur.fetchone()
        if not user:
            return JsonResponse({"error": "Invalid credentials"}, status=401)
        token = _create_session(db, user["id"])
        return JsonResponse({"token": token, "user": {"id": user["id"], "email": user["email"]}})
    finally:
        db.close()


@csrf_exempt
@require_POST
@require_auth
def logout(request):
    """POST /api/auth/logout"""
    auth = request.headers.get("Authorization", "")
    token = auth.replace("Bearer ", "").strip()
    db = get_db()
    try:
        with db.cursor() as cur:
            cur.execute("DELETE FROM sessions WHERE token=%s", (token,))
        db.commit()
    finally:
        db.close()
    return JsonResponse({"success": True})


def _create_session(db, user_id):
    token = str(uuid.uuid4())
    expires = datetime.utcnow() + timedelta(days=30)
    with db.cursor() as cur:
        cur.execute(
            "INSERT INTO sessions (token, user_id, expires_at) VALUES (%s, %s, %s)",
            (token, user_id, expires)
        )
    db.commit()
    return token


# ─── PROFILE VIEWS ────────────────────────────────────────────────────────────

@csrf_exempt
@require_auth
def profile(request):
    """GET /api/profile  |  POST /api/profile {display_name, avatar_url}"""
    db = get_db()
    try:
        if request.method == "GET":
            with db.cursor() as cur:
                cur.execute("SELECT display_name, avatar_url FROM profiles WHERE user_id=%s", (request.user_id,))
                row = cur.fetchone()
            return JsonResponse(row or {})
        else:
            data = json.loads(request.body)
            with db.cursor() as cur:
                cur.execute(
                    "UPDATE profiles SET display_name=%s, avatar_url=%s WHERE user_id=%s",
                    (data.get("display_name"), data.get("avatar_url"), request.user_id)
                )
            db.commit()
            return JsonResponse({"success": True})
    finally:
        db.close()


# ─── PROMPT GENERATION (replaces Supabase Edge Function) ─────────────────────

@csrf_exempt
@require_POST
@require_auth
def generate_suggestions(request):
    """
    POST /api/prompts/suggest  {query: str}
    Returns 5 prompt suggestions at different levels.
    Uses local NLP engine (no external API needed).
    """
    data = json.loads(request.body)
    query = data.get("query", "").strip()
    if not query:
        return JsonResponse({"error": "query required"}, status=400)

    suggestions = _build_prompt_suggestions(query)
    return JsonResponse({"suggestions": suggestions})


@csrf_exempt
@require_POST
@require_auth
def chat(request):
    """
    POST /api/prompts/chat  {prompt: str}
    Generates an AI response. Uses local Transformer model.
    Streams SSE if ?stream=1 is set (optional).
    """
    data = json.loads(request.body)
    prompt = data.get("prompt", "").strip()
    if not prompt:
        return JsonResponse({"error": "prompt required"}, status=400)

    response_text = _run_ai_model(prompt)
    return JsonResponse({"response": response_text})


def _build_prompt_suggestions(query: str) -> list:
    """
    Local NLP-powered prompt suggestion engine.
    Generates 5 optimized prompt variants from a rough user query.
    Maps exactly to the labels used by the React frontend:
    Short | Detailed | Step-by-Step | Expert | Beginner
    """
    try:
        from nltk.tokenize import word_tokenize
        from nltk.corpus import stopwords
        tokens = word_tokenize(query.lower())
        stop_words = set(stopwords.words("english"))
        keywords = [w for w in tokens if w.isalpha() and w not in stop_words][:6]
        kw_str = ", ".join(keywords) if keywords else query
    except Exception:
        kw_str = query

    return [
        {
            "label": "Short",
            "prompt": f"In 2-3 sentences, answer: {query}"
        },
        {
            "label": "Detailed",
            "prompt": (
                f"Provide a comprehensive and well-structured response about: {query}. "
                f"Key concepts to cover: {kw_str}. "
                f"Include examples and explain each point clearly."
            )
        },
        {
            "label": "Step-by-Step",
            "prompt": (
                f"Walk me through a step-by-step explanation of: {query}. "
                f"Number each step and explain the reasoning behind it. "
                f"Start from the basics and build up progressively."
            )
        },
        {
            "label": "Expert",
            "prompt": (
                f"As a domain expert, provide a technical analysis of: {query}. "
                f"Focus on: {kw_str}. "
                f"Include nuances, edge cases, best practices, and potential pitfalls. "
                f"Use precise technical language."
            )
        },
        {
            "label": "Beginner",
            "prompt": (
                f"Explain {query} as if I am a complete beginner with no prior knowledge. "
                f"Use simple language, relatable analogies, and avoid jargon. "
                f"End with a practical takeaway I can use immediately."
            )
        },
    ]


def _run_ai_model(prompt: str) -> str:
    """
    Run the local Transformer summarization/generation model.
    Swap this out with an OpenAI/Gemini API call if preferred.
    """
    try:
        from transformers import pipeline
        generator = pipeline("text2text-generation", model="google/flan-t5-base")
        result = generator(prompt, max_length=300, do_sample=False)
        return result[0]["generated_text"]
    except Exception as e:
        # Fallback: rule-based response
        return (
            f"[AI Model not loaded — install transformers and run: "
            f"pip install transformers torch]\n\nYour prompt was received:\n{prompt[:200]}..."
        )


# ─── PROMPT HISTORY ───────────────────────────────────────────────────────────

@csrf_exempt
@require_auth
def prompt_history(request):
    """
    GET  /api/history          → list all history for user
    POST /api/history          → {original_query, selected_prompt, ai_response}
    DELETE /api/history/<id>   → delete one record
    """
    db = get_db()
    try:
        if request.method == "GET":
            with db.cursor() as cur:
                cur.execute(
                    "SELECT id, original_query, selected_prompt, ai_response, created_at "
                    "FROM prompt_history WHERE user_id=%s ORDER BY created_at DESC",
                    (request.user_id,)
                )
                rows = cur.fetchall()
            # Convert datetime to ISO string for JSON
            for r in rows:
                if isinstance(r["created_at"], datetime):
                    r["created_at"] = r["created_at"].isoformat()
            return JsonResponse({"data": rows})

        elif request.method == "POST":
            data = json.loads(request.body)
            record_id = str(uuid.uuid4())
            with db.cursor() as cur:
                cur.execute(
                    "INSERT INTO prompt_history (id, user_id, original_query, selected_prompt, ai_response) "
                    "VALUES (%s, %s, %s, %s, %s)",
                    (record_id, request.user_id,
                     data["original_query"], data["selected_prompt"], data.get("ai_response"))
                )
            db.commit()
            return JsonResponse({"id": record_id})

        elif request.method == "DELETE":
            record_id = request.GET.get("id")
            with db.cursor() as cur:
                cur.execute(
                    "DELETE FROM prompt_history WHERE id=%s AND user_id=%s",
                    (record_id, request.user_id)
                )
            db.commit()
            return JsonResponse({"success": True})
    finally:
        db.close()


# ─── COLLECTIONS ──────────────────────────────────────────────────────────────

@csrf_exempt
@require_auth
def collections(request):
    """GET/POST /api/collections"""
    db = get_db()
    try:
        if request.method == "GET":
            with db.cursor() as cur:
                cur.execute(
                    "SELECT id, name, description, created_at FROM prompt_collections "
                    "WHERE user_id=%s ORDER BY created_at DESC",
                    (request.user_id,)
                )
                rows = cur.fetchall()
            for r in rows:
                if isinstance(r["created_at"], datetime):
                    r["created_at"] = r["created_at"].isoformat()
            return JsonResponse({"data": rows})

        elif request.method == "POST":
            data = json.loads(request.body)
            cid = str(uuid.uuid4())
            with db.cursor() as cur:
                cur.execute(
                    "INSERT INTO prompt_collections (id, user_id, name, description) VALUES (%s,%s,%s,%s)",
                    (cid, request.user_id, data["name"], data.get("description"))
                )
            db.commit()
            return JsonResponse({"id": cid})
    finally:
        db.close()


@csrf_exempt
@require_auth
def collection_detail(request, collection_id):
    """DELETE /api/collections/<id>"""
    db = get_db()
    try:
        if request.method == "DELETE":
            with db.cursor() as cur:
                cur.execute(
                    "DELETE FROM prompt_collections WHERE id=%s AND user_id=%s",
                    (collection_id, request.user_id)
                )
            db.commit()
            return JsonResponse({"success": True})
    finally:
        db.close()


@csrf_exempt
@require_auth
def collection_prompts(request, collection_id):
    """GET/POST /api/collections/<id>/prompts"""
    db = get_db()
    try:
        if request.method == "GET":
            with db.cursor() as cur:
                # Verify ownership
                cur.execute(
                    "SELECT id FROM prompt_collections WHERE id=%s AND user_id=%s",
                    (collection_id, request.user_id)
                )
                if not cur.fetchone():
                    return JsonResponse({"error": "Not found"}, status=404)
                cur.execute(
                    "SELECT id, prompt_text, label, created_at FROM collection_prompts "
                    "WHERE collection_id=%s ORDER BY created_at DESC",
                    (collection_id,)
                )
                rows = cur.fetchall()
            for r in rows:
                if isinstance(r["created_at"], datetime):
                    r["created_at"] = r["created_at"].isoformat()
            return JsonResponse({"data": rows})

        elif request.method == "POST":
            data = json.loads(request.body)
            pid = str(uuid.uuid4())
            with db.cursor() as cur:
                cur.execute(
                    "INSERT INTO collection_prompts (id, collection_id, prompt_text, label) VALUES (%s,%s,%s,%s)",
                    (pid, collection_id, data["prompt_text"], data.get("label"))
                )
            db.commit()
            return JsonResponse({"id": pid})

        elif request.method == "DELETE":
            prompt_id = request.GET.get("prompt_id")
            with db.cursor() as cur:
                cur.execute("DELETE FROM collection_prompts WHERE id=%s", (prompt_id,))
            db.commit()
            return JsonResponse({"success": True})
    finally:
        db.close()


# ─── DASHBOARD STATS ─────────────────────────────────────────────────────────

@require_GET
@require_auth
def dashboard_stats(request):
    """GET /api/dashboard"""
    db = get_db()
    try:
        with db.cursor() as cur:
            cur.execute(
                "SELECT ai_response, created_at FROM prompt_history WHERE user_id=%s ORDER BY created_at ASC",
                (request.user_id,)
            )
            rows = cur.fetchall()

        now = datetime.utcnow()
        week_ago = now - timedelta(days=7)
        this_week = sum(1 for r in rows if r["created_at"] and r["created_at"] >= week_ago)
        avg_len = (
            round(sum(len(r["ai_response"] or "") for r in rows) / len(rows))
            if rows else 0
        )

        # Build last-7-days chart data
        last7 = [(now - timedelta(days=6 - i)).strftime("%m-%d") for i in range(7)]
        date_map = {d: 0 for d in last7}
        for r in rows:
            if r["created_at"]:
                key = r["created_at"].strftime("%m-%d")
                if key in date_map:
                    date_map[key] += 1

        return JsonResponse({
            "totalPrompts": len(rows),
            "thisWeek": this_week,
            "avgResponseLen": avg_len,
            "dailyData": [{"date": d, "count": date_map[d]} for d in last7],
        })
    finally:
        db.close()
