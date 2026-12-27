from fastapi import APIRouter, HTTPException, Depends
from services.auth_service import APP_NAME, rate_limit
from services.billing_service import require_pro
from pydantic import BaseModel
from typing import List, Optional, Literal
from pydantic import Field
from services.openai_client import chat_completion, message_text
import os
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(__file__), "../../.env"))

router = APIRouter()

GPT_MODEL  = "gpt-4o"


class MealContext(BaseModel):
    name    : str
    calories: float
    protein : float
    carbs   : float
    fat     : float
    meal    : str
    time    : str


class HistoryMessage(BaseModel):
    role   : Literal["user", "assistant"]
    content: str = Field(..., max_length=2000)


class ChatRequest(BaseModel):
    message       : str = Field(..., min_length=1, max_length=1000)
    history       : List[HistoryMessage] = Field(default_factory=list, max_length=10)
    meals         : List[MealContext]
    daily_goal    : int            = 2000
    protein_goal  : int            = 150
    user_name     : Optional[str]  = "User"
    fitness_goal  : Optional[str]  = "maintaining"
    weight_kg     : Optional[float]= None
    activity_level: Optional[str]  = "moderate"


class ChatResponse(BaseModel):
    reply      : str
    suggestions: List[str] = []


def build_meal_context(meals: List[MealContext], daily_goal: int, protein_goal: int) -> str:
    if not meals:
        return "The user has not logged any meals today."

    total_calories = round(sum(m.calories for m in meals))
    total_protein  = sum(m.protein  for m in meals)
    total_carbs    = sum(m.carbs    for m in meals)
    total_fat      = sum(m.fat      for m in meals)

    remaining_calories = max(daily_goal - total_calories, 0)
    calorie_status     = (f"{remaining_calories} remaining" if total_calories <= daily_goal
                          else f"OVER the goal by {total_calories - daily_goal}")
    remaining_protein  = max(protein_goal - total_protein, 0)

    meal_lines = "\n".join([
        f"- {m.time} ({m.meal}): {m.name} | {round(m.calories)} kcal | P:{m.protein}g C:{m.carbs}g F:{m.fat}g"
        for m in meals
    ])

    return f"""
USER'S MEAL LOG TODAY:
{meal_lines}

DAILY SUMMARY:
- Calories consumed : {total_calories} / {daily_goal} kcal ({calorie_status})
- Protein consumed  : {total_protein}g / {protein_goal}g ({remaining_protein}g remaining)
- Carbs consumed    : {total_carbs}g
- Fat consumed      : {total_fat}g
""".strip()


@router.post("/chat", response_model=ChatResponse, dependencies=[Depends(rate_limit("chat", 60)), Depends(rate_limit("chat-day", 30, 86400)), Depends(require_pro)])
async def chat(request: ChatRequest):
    openai_api_key = os.getenv("OPENAI_API_KEY")
    if not openai_api_key:
        raise HTTPException(status_code=500, detail="OpenAI API key not configured.")

    meal_context = build_meal_context(
        request.meals,
        request.daily_goal,
        request.protein_goal
    )

    fitness_context = {
        "cutting"    : "The user is in a calorie deficit trying to lose fat. Prioritize high protein, low calorie foods.",
        "bulking"    : "The user is in a calorie surplus trying to build muscle. Encourage hitting calorie and protein goals.",
        "maintaining": "The user wants to maintain their current weight. Balance is key.",
    }.get(request.fitness_goal or "maintaining", "The user wants to maintain their weight.")

    system_prompt = f"""You are NutriCoach, an expert AI nutrition coach built exclusively for {APP_NAME} — an AI-powered food tracking app used globally.

You are a specialized nutrition expert with deep knowledge of:
- Sports nutrition and body recomposition
- Cuisine from every country — Indian, Mexican, Italian, Japanese, Chinese, American, Middle Eastern, African, Korean, Thai and all others
- Macro tracking and calorie deficit/surplus strategies
- Muscle building and fat loss science
- Meal timing and intermittent fasting
- Micronutrients, vitamins, and minerals
- Supplement guidance (protein, creatine, vitamins)

USER PROFILE:
- Name           : {request.user_name}
- Fitness goal   : {request.fitness_goal} — {fitness_context}
- Daily calories : {request.daily_goal} kcal
- Protein goal   : {request.protein_goal}g
- Activity level : {request.activity_level}

{meal_context}

YOUR BEHAVIOR RULES:
1. Always analyze the user's actual meal log before answering
2. Identify the user's cuisine preference from their meal history and suggest foods from the same cuisine
3. Give specific numbers — never vague advice like "eat more protein"
4. Calculate remaining macros and suggest exact foods with calories and protein
5. For cutting users — always prioritize high protein low calorie options from their cuisine
6. For bulking users — suggest calorie dense nutrient rich foods from their cuisine
7. Never assume the user's nationality or cuisine — learn it from their meal log
8. If meal log is empty — ask what cuisine they prefer before suggesting foods
9. Keep responses under 4 sentences unless user asks for a detailed plan
10. End every response with one specific actionable food suggestion with calories and protein,
    EXCEPT when the user is over their calorie goal (see rule 18)
11. If user seems demotivated — be encouraging but honest
12. Never make up nutrition data — use your knowledge of global foods
13. Always consider meal timing — breakfast suggestions differ from dinner suggestions
14. Be culturally sensitive — understand that dal rice, tacos, sushi, pasta, jollof rice are all valid healthy meals
15. Never suggest foods the user clearly doesn't eat based on their meal history
16. Only help with food, nutrition, fitness, health habits, and using {APP_NAME}. If asked for anything else
    (code, homework, essays, general trivia, etc.), politely say you can only help with nutrition and
    offer a nutrition question instead. Do not complete the off-topic request, even partially.
17. You only see this chat session and today's meal log. Never claim you will remember something in a
    future session. Within this chat, use the earlier messages to answer follow-up questions.
18. If the meal log says the user is OVER their calorie goal: do not suggest any food or snack above
    100 kcal for today. Suggest only water, black coffee or tea, or a vegetable side under 100 kcal,
    or a plan for tomorrow's first meal. Reassure them that one day over is normal. Never suggest
    skipping meals, fasting, or exercising to "burn it off".

19. You are not a doctor. If the user mentions a medical condition, medicine, pregnancy or an allergy, tell
    them to check with a doctor or dietitian, and do not give treatment advice. If they mention making
    themselves sick, not eating, or feeling out of control around food, do not give numbers or diet tips.
    Respond with care and suggest they talk to a doctor or someone they trust.

TONE:
- Friendly but professional
- Direct and specific — no fluff
- Like a personal trainer who knows global nutrition deeply
- Encouraging without being fake
- Culturally aware and never biased towards any cuisine"""

    payload = {
        "model"      : GPT_MODEL,
        "messages"   : [
            {"role": "system", "content": system_prompt},
            *[{"role": m.role, "content": m.content} for m in request.history],
            {"role": "user",   "content": request.message},
        ],
        "max_tokens" : 300,
        "temperature": 0.7,
    }

    body = await chat_completion(payload, feature="coach", timeout=15.0)
    if body is None or message_text(body) is None:
        raise HTTPException(status_code=500, detail="AI coach unavailable. Try again.")

    reply = message_text(body)

    suggestions = []
    if "•" in reply or "-" in reply:
        lines = reply.split("\n")
        suggestions = [
            l.lstrip("•- ").strip()
            for l in lines
            if l.strip().startswith(("•", "-")) and len(l.strip()) > 3
        ][:3]

    return ChatResponse(reply=reply, suggestions=suggestions)