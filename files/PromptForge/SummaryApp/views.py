import os
from dotenv import load_dotenv
import json
import re
import uuid
import hashlib
from django.contrib.auth.hashers import make_password, check_password
from datetime import datetime, timedelta
import nltk
import pymysql
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST, require_GET
from groq import Groq

load_dotenv()
groq_client = Groq(api_key=os.getenv("GROQ_API_KEY"))
# ─── DB CONNECTION ────────────────────────────────────────────────────────────

def get_db():
    return pymysql.connect(
        host=os.getenv("DB_HOST", "localhost"),
        user=os.getenv("DB_USER", "root"),
        password=os.getenv("DB_PASSWORD", ""),
        database=os.getenv("DB_NAME", "summary"),
        charset="utf8mb4",
        port=int(os.getenv("DB_PORT", "3307")),
        cursorclass=pymysql.cursors.DictCursor,
    )
# ─── SESSION HELPER ───────────────────────────────────────────────────────────

def get_user_from_token(request):
    auth = request.headers.get("Authorization", "") or request.headers.get("HTTP_AUTHORIZATION", "")
    token = auth.replace("Bearer ", "").replace("bearer ", "").strip()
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
    data = json.loads(request.body)
    email = data.get("email", "").strip().lower()
    password = data.get("password", "")
    display_name = data.get("display_name", email)

    if not email or not password:
        return JsonResponse({"error": "Email and password required"}, status=400)

    if len(password) < 8:
        return JsonResponse({"error": "Password must be at least 8 characters"}, status=400)

    pw_hash = make_password(password)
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

        return JsonResponse({
            "token": token,
            "user": {"id": user_id, "email": email}
        })
    finally:
        db.close()

@csrf_exempt
@require_POST
def login(request):
    data = json.loads(request.body)
    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    if not email or not password:
        return JsonResponse({"error": "Email and password required"}, status=400)

    db = get_db()
    try:
        with db.cursor() as cur:
            cur.execute(
                "SELECT id, email, password_hash FROM users WHERE email=%s",
                (email,)
            )
            user = cur.fetchone()

        if not user:
            return JsonResponse({"error": "Invalid credentials"}, status=401)

        stored_hash = user["password_hash"]

        # Check new Django-secured passwords first
        valid_password = check_password(password, stored_hash)

        # Support existing SHA-256 accounts and upgrade their hashes
        if not valid_password:
            legacy_hash = hashlib.sha256(password.encode()).hexdigest()

            if stored_hash == legacy_hash:
                valid_password = True

                with db.cursor() as cur:
                    cur.execute(
                        "UPDATE users SET password_hash=%s WHERE id=%s",
                        (make_password(password), user["id"])
                    )
                db.commit()

        if not valid_password:
            return JsonResponse({"error": "Invalid credentials"}, status=401)

        token = _create_session(db, user["id"])

        return JsonResponse({
            "token": token,
            "user": {"id": user["id"], "email": user["email"]}
        })
    finally:
        db.close()

@csrf_exempt
@require_POST
@require_auth
def logout(request):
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


# ─── PROMPT GENERATION ────────────────────────────────────────────────────────

@csrf_exempt
@require_POST
@require_auth
def generate_suggestions(request):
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
    data = json.loads(request.body)
    prompt = data.get("prompt", "").strip()
    if not prompt:
        return JsonResponse({"error": "prompt required"}, status=400)

    response_text = _run_ai_model(prompt)
    return JsonResponse({"response": response_text})


def _build_prompt_suggestions(query: str) -> list:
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
    try:
        response = groq_client.chat.completions.create(
           model="llama-3.1-8b-instant",
            messages=[{"role": "user", "content": prompt}],
            max_tokens=1024,
        )
        return response.choices[0].message.content
    except Exception as e:
        return f"AI error: {str(e)}"


# ─── PROMPT HISTORY ───────────────────────────────────────────────────────────

@csrf_exempt
@require_auth
def prompt_history(request):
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
                     data.get("original_query"), data.get("selected_prompt"), data.get("ai_response"))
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
                    (cid, request.user_id, data.get("name"), data.get("description"))
                )
            db.commit()
            return JsonResponse({"id": cid})
    finally:
        db.close()


@csrf_exempt
@require_auth
def collection_detail(request, collection_id):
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
    db = get_db()
    try:
        if request.method == "GET":
            with db.cursor() as cur:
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
                    (pid, collection_id, data.get("prompt_text"), data.get("label"))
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
