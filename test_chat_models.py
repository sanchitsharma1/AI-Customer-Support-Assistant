from langchain_google_genai import ChatGoogleGenerativeAI
from dotenv import load_dotenv
import os

load_dotenv()
api_key = os.getenv("GEMINI_API_KEY")

test_models = [
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-2.0-flash-lite",
    "gemini-flash-latest",
    "gemini-flash-lite-latest",
    "gemini-pro-latest"
]

for m in test_models:
    try:
        model = ChatGoogleGenerativeAI(model=m, google_api_key=api_key, max_retries=1)
        res = model.invoke("Hello, say 'Test'")
        print(f"SUCCESS with {m}")
        break
    except Exception as e:
        print(f"FAILED with {m}: {str(e)[:200]}")
