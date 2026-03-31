"""
SummaryApp/urls.py
All API routes that replace Supabase REST + Edge Function endpoints.
"""

from django.urls import path
from . import views

urlpatterns = [
    # Auth
    path("api/auth/signup",  views.signup,  name="signup"),
    path("api/auth/login",   views.login,   name="login"),
    path("api/auth/logout",  views.logout,  name="logout"),

    # Profile
    path("api/profile", views.profile, name="profile"),

    # Prompt generation (replaces Supabase Edge Function)
    path("api/prompts/suggest", views.generate_suggestions, name="suggest"),
    path("api/prompts/chat",    views.chat,                 name="chat"),

    # History
    path("api/history", views.prompt_history, name="history"),

    # Collections
    path("api/collections",                              views.collections,         name="collections"),
    path("api/collections/<str:collection_id>",          views.collection_detail,   name="collection_detail"),
    path("api/collections/<str:collection_id>/prompts",  views.collection_prompts,  name="collection_prompts"),

    # Dashboard
    path("api/dashboard", views.dashboard_stats, name="dashboard"),
]
