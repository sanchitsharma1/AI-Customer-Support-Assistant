from langchain_google_genai import GoogleGenerativeAIEmbeddings
from dotenv import load_dotenv
import os

load_dotenv()
api_key = os.getenv("GEMINI_API_KEY")

test_models = [
    "models/text-embedding-004",
    "models/embedding-001",
    "models/text-embedding-004",
    "models/gemini-embedding-001",
    "models/gemini-embedding-2-preview",
    "models/gemini-embedding-2"
]

for m in test_models:
    try:
        embeddings = GoogleGenerativeAIEmbeddings(model=m, google_api_key=api_key)
        res = embeddings.embed_query("hello")
        print(f"SUCCESS with {m}")
        break
    except Exception as e:
        print(f"FAILED with {m}: {e}")
