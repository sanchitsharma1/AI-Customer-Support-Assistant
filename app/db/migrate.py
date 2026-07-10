from sqlalchemy import inspect, text

from app.db.session import engine


def run_migrations():
    """Apply lightweight schema migrations for existing SQLite databases."""
    inspector = inspect(engine)

    if "chat_messages" not in inspector.get_table_names():
        return

    columns = {col["name"] for col in inspector.get_columns("chat_messages")}

    if "sources" not in columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE chat_messages ADD COLUMN sources JSON"))