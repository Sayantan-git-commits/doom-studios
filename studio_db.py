"""Database and Authentication module for Doom Studios.

Supports PostgreSQL via pg8000 with automatic fallback to SQLite
when a PostgreSQL database server is not reachable on localhost:5432.
"""

from __future__ import annotations

import os
import json
import sqlite3
import hashlib
import secrets
import threading
import time
from datetime import datetime
from typing import Optional, Dict, Any, List

import studio_paths
from studio_brands import BrandError, BrandStore, clean_profile

SQLITE_PATH = studio_paths.DATABASE

# The owner is whoever makes the first account. On a server the owner comes from the environment instead, so a stranger
# cannot be first. There is no built-in password.
ADMIN_EMAIL = "studio-owner"  # the key the owner's own work is saved under, whatever their email is
SEED_EMAIL = (os.environ.get("DOOM_STUDIO_ADMIN_EMAIL") or "").strip().lower()
SEED_PASSWORD = os.environ.get("DOOM_STUDIO_ADMIN_PASSWORD") or ""
OPEN_SIGNUPS = os.environ.get("DOOM_STUDIO_SIGNUPS", "").lower() == "open"  # otherwise only the first account can be made
TRIES, TRY_WINDOW = 8, 900  # wrong passwords from one place for one email, and for how many seconds they count

# PostgreSQL connection environment variables
PG_HOST = os.environ.get("PGHOST", "localhost")
PG_PORT = int(os.environ.get("PGPORT", "5432"))
PG_USER = os.environ.get("PGUSER", os.environ.get("POSTGRES_USER", "postgres"))
PG_PASSWORD = os.environ.get("PGPASSWORD", os.environ.get("POSTGRES_PASSWORD", "postgres"))
PG_DATABASE = os.environ.get("PGDATABASE", os.environ.get("POSTGRES_DB", "doom_studio"))

_active_engine = "none"
_pg_available = False


def _hash_password(password: str, salt: Optional[str] = None) -> tuple[str, str]:
    """scrypt: slow on purpose, so a stolen database does not give the passwords away."""
    salt = salt or secrets.token_hex(16)
    return hashlib.scrypt(password.encode("utf-8"), salt=salt.encode(), n=2 ** 14, r=8, p=1).hex(), salt


def _verify_password(password: str, hashed: str, salt: str) -> bool:
    return secrets.compare_digest(_hash_password(password, salt)[0], hashed)


_wrong: Dict[Any, List[float]] = {}
_wrong_lock = threading.Lock()


def _check_tries(key) -> None:
    with _wrong_lock:
        now = time.monotonic()
        for k in [k for k, times in _wrong.items() if now - times[-1] > TRY_WINDOW]:
            del _wrong[k]
        if len([t for t in _wrong.get(key, []) if now - t < TRY_WINDOW]) >= TRIES:
            raise ValueError("Too many wrong passwords. Wait 15 minutes and try again.")


def _count_wrong(key) -> None:
    with _wrong_lock:
        _wrong.setdefault(key, []).append(time.monotonic())


class DatabaseAdapter:
    def __init__(self):
        self.engine = "sqlite"
        self._init_db()

    def _init_db(self):
        global _active_engine, _pg_available
        try:
            import pg8000.native
            conn = pg8000.native.Connection(
                user=PG_USER,
                password=PG_PASSWORD,
                host=PG_HOST,
                port=PG_PORT,
                database=PG_DATABASE,
                timeout=2
            )
            conn.run("""
                CREATE TABLE IF NOT EXISTS studio_users (
                    id SERIAL PRIMARY KEY,
                    email VARCHAR(255) UNIQUE NOT NULL,
                    password_hash VARCHAR(255) NOT NULL,
                    salt VARCHAR(64) NOT NULL,
                    name VARCHAR(255) NOT NULL,
                    role VARCHAR(50) NOT NULL DEFAULT 'user',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    last_login TIMESTAMP
                );
            """)
            conn.run("""
                CREATE TABLE IF NOT EXISTS studio_projects (
                    email VARCHAR(255) PRIMARY KEY,
                    project_json TEXT NOT NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
            """)
            conn.run("""
                CREATE TABLE IF NOT EXISTS studio_project_versions (
                    id SERIAL PRIMARY KEY,
                    email VARCHAR(255) NOT NULL,
                    version_label VARCHAR(255) NOT NULL,
                    layer_count INTEGER NOT NULL DEFAULT 0,
                    project_json TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
            """)
            conn.run("""
                CREATE TABLE IF NOT EXISTS studio_brand_assets (
                    email VARCHAR(255) PRIMARY KEY,
                    assets_json TEXT NOT NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
            """)
            conn.run("""
                CREATE TABLE IF NOT EXISTS studio_sessions (
                    token VARCHAR(128) PRIMARY KEY,
                    email VARCHAR(255) NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
            """)
            conn.close()
            self.engine = "postgresql"
            _active_engine = "postgresql"
            _pg_available = True
            print(f"[DB] Connected to PostgreSQL at {PG_HOST}:{PG_PORT}/{PG_DATABASE}", flush=True)
        except Exception:
            self.engine = "sqlite"
            _active_engine = "sqlite"
            _pg_available = False
            conn = sqlite3.connect(SQLITE_PATH)
            c = conn.cursor()
            c.execute("""
                CREATE TABLE IF NOT EXISTS studio_users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    email TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    salt TEXT NOT NULL,
                    name TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'user',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    last_login TIMESTAMP
                );
            """)
            c.execute("""
                CREATE TABLE IF NOT EXISTS studio_projects (
                    email TEXT PRIMARY KEY,
                    project_json TEXT NOT NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
            """)
            c.execute("""
                CREATE TABLE IF NOT EXISTS studio_project_versions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    email TEXT NOT NULL,
                    version_label TEXT NOT NULL,
                    layer_count INTEGER NOT NULL DEFAULT 0,
                    project_json TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
            """)
            c.execute("""
                CREATE TABLE IF NOT EXISTS studio_brand_assets (
                    email TEXT PRIMARY KEY,
                    assets_json TEXT NOT NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
            """)
            c.execute("""
                CREATE TABLE IF NOT EXISTS studio_sessions (
                    token TEXT PRIMARY KEY,
                    email TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
            """)
            conn.commit()
            conn.close()
            print(f"[DB] Using SQLite database storage at {SQLITE_PATH}", flush=True)

        self._ensure_admin_user()
        self.brands = BrandStore(self)

    def _ensure_admin_user(self):
        if not (SEED_EMAIL and SEED_PASSWORD):
            return
        h, salt = _hash_password(SEED_PASSWORD)
        if self.engine == "postgresql":
            try:
                conn = self._get_pg_conn()
                rows = conn.run("SELECT id FROM studio_users WHERE email = :email", email=SEED_EMAIL)
                if not rows:
                    conn.run("""
                        INSERT INTO studio_users (email, password_hash, salt, name, role)
                        VALUES (:email, :h, :salt, :name, 'admin')
                    """, email=SEED_EMAIL, h=h, salt=salt, name="Owner")
                else:
                    conn.run("""
                        UPDATE studio_users 
                        SET role = 'admin', password_hash = :h, salt = :salt 
                        WHERE email = :email
                    """, email=SEED_EMAIL, h=h, salt=salt)
                conn.close()
            except Exception as e:
                print(f"[DB Warning] Could not seed admin in PostgreSQL: {e}", flush=True)
        else:
            conn = self._get_sqlite_conn()
            c = conn.cursor()
            c.execute("SELECT id FROM studio_users WHERE email = ?", (SEED_EMAIL,))
            row = c.fetchone()
            if not row:
                c.execute("""
                    INSERT INTO studio_users (email, password_hash, salt, name, role)
                    VALUES (?, ?, ?, ?, 'admin')
                """, (SEED_EMAIL, h, salt, "Owner"))
            else:
                c.execute("""
                    UPDATE studio_users 
                    SET role = 'admin', password_hash = ?, salt = ? 
                    WHERE email = ?
                """, (h, salt, SEED_EMAIL))
            conn.commit()
            conn.close()

    def _get_pg_conn(self):
        import pg8000.native
        return pg8000.native.Connection(
            user=PG_USER,
            password=PG_PASSWORD,
            host=PG_HOST,
            port=PG_PORT,
            database=PG_DATABASE,
            timeout=5
        )

    def _get_sqlite_conn(self):
        conn = sqlite3.connect(SQLITE_PATH)
        conn.row_factory = sqlite3.Row
        return conn

    def register(self, email: str, password: str, name: Optional[str] = None) -> Dict[str, Any]:
        email = email.strip().lower()
        if not email or "@" not in email:
            raise ValueError("A valid email address is required.")
        if len(password) < 8:
            raise ValueError("Password must be at least 8 characters.")

        first = not self._any_account()
        if not (first or OPEN_SIGNUPS):
            raise ValueError("New accounts are closed on this Studio.")
        role = "admin" if first else "user"
        name = name.strip() if name else email.split("@")[0].capitalize()
        h, salt = _hash_password(password)

        if self.engine == "postgresql":
            conn = self._get_pg_conn()
            existing = conn.run("SELECT id FROM studio_users WHERE email = :email", email=email)
            if existing:
                conn.close()
                raise ValueError("An account with this email already exists.")
            rows = conn.run("""
                INSERT INTO studio_users (email, password_hash, salt, name, role)
                VALUES (:email, :h, :salt, :name, :role)
                RETURNING id
            """, email=email, h=h, salt=salt, name=name, role=role)
            user_id = rows[0][0] if rows else None
            conn.close()
        else:
            conn = self._get_sqlite_conn()
            c = conn.cursor()
            c.execute("SELECT id FROM studio_users WHERE email = ?", (email,))
            if c.fetchone():
                conn.close()
                raise ValueError("An account with this email already exists.")
            c.execute("""
                INSERT INTO studio_users (email, password_hash, salt, name, role)
                VALUES (?, ?, ?, ?, ?)
            """, (email, h, salt, name, role))
            user_id = c.lastrowid
            conn.commit()
            conn.close()

        return self.login(email, password)

    def _any_account(self) -> bool:
        if self.engine == "postgresql":
            conn = self._get_pg_conn()
            rows = conn.run("SELECT 1 FROM studio_users LIMIT 1")
        else:
            conn = self._get_sqlite_conn()
            rows = conn.execute("SELECT 1 FROM studio_users LIMIT 1").fetchall()
        conn.close()
        return bool(rows)

    def has_account(self, email: str) -> bool:
        email = email.strip().lower()
        if self.engine == "postgresql":
            conn = self._get_pg_conn()
            rows = conn.run("SELECT id FROM studio_users WHERE email = :email", email=email)
        else:
            conn = self._get_sqlite_conn()
            rows = conn.execute("SELECT id FROM studio_users WHERE email = ?", (email,)).fetchall()
        conn.close()
        return bool(rows)

    def register_brand(self, email: str, password: str, name: Optional[str], brand: Any, profile: Any) -> Dict[str, Any]:
        """Create a brand and its first member. Someone who already has an account adds the brand with their own password."""
        self.brands.check_name(brand)
        clean_profile(profile)  # every answer is checked before an account is made
        if self.has_account(email):
            try:
                self.logout(self.login(email, password)["token"])
            except ValueError:
                raise BrandError("This email already has an account. Use its password to add a brand to it.", "password")
        else:
            self.logout(self.register(email, password, name)["token"])
        self.brands.create(brand, profile, email.strip().lower())
        return self.login(email, password, brand=brand)

    def login(self, email: str, password: str, brand: Optional[str] = None, client: str = "") -> Dict[str, Any]:
        """`brand` None signs in the person; otherwise it opens that brand's workspace, for its members only."""
        email = email.strip().lower()
        user_record, key = None, (client, email)
        _check_tries(key)

        if self.engine == "postgresql":
            conn = self._get_pg_conn()
            rows = conn.run("""
                SELECT id, email, password_hash, salt, name, role 
                FROM studio_users WHERE email = :email
            """, email=email)
            conn.close()
            if rows:
                r = rows[0]
                user_record = {
                    "id": r[0], "email": r[1], "password_hash": r[2],
                    "salt": r[3], "name": r[4], "role": r[5]
                }
        else:
            conn = self._get_sqlite_conn()
            c = conn.cursor()
            c.execute("""
                SELECT id, email, password_hash, salt, name, role 
                FROM studio_users WHERE email = ?
            """, (email,))
            row = c.fetchone()
            conn.close()
            if row:
                user_record = dict(row)

        # The same answer for a wrong email and a wrong password: it must not tell strangers which emails exist here.
        if not user_record or not _verify_password(password, user_record["password_hash"], user_record["salt"]):
            _count_wrong(key)
            raise ValueError("The email or the password is not right.")

        brand_record = None
        if brand is not None:
            brand_record = self.brands.for_member(brand, email)
            if not brand_record:
                raise BrandError("This email is not part of that brand. Check the brand name.", "brand")

        token = secrets.token_hex(24)
        if self.engine == "postgresql":
            conn = self._get_pg_conn()
            conn.run("UPDATE studio_users SET last_login = CURRENT_TIMESTAMP WHERE email = :email", email=email)
            conn.run("INSERT INTO studio_sessions (token, email) VALUES (:token, :email)", token=token, email=email)
            conn.close()
        else:
            conn = self._get_sqlite_conn()
            c = conn.cursor()
            c.execute("UPDATE studio_users SET last_login = CURRENT_TIMESTAMP WHERE email = ?", (email,))
            c.execute("INSERT INTO studio_sessions (token, email) VALUES (?, ?)", (token, email))
            conn.commit()
            conn.close()

        if brand_record:
            self.brands.open_session(token, brand_record["id"])
        user = self._for_session({k: user_record[k] for k in ("id", "email", "name", "role")}, brand_record)
        brand_assets = self.get_brand_assets(user["workspace"])
        project = self.get_project(user["workspace"])

        return {
            "token": token,
            "user": user,
            "brandAssets": brand_assets,
            "project": project,
            "dbEngine": self.engine
        }

    @staticmethod
    def _for_session(user: Dict[str, Any], brand: Optional[Dict[str, Any]]) -> Dict[str, Any]:
        """The user as this session sees them. `workspace` is the key their projects and assets are saved under."""
        if not brand:
            return {**user, "workspace": ADMIN_EMAIL if user["role"] == "admin" else user["email"], "brand": None}
        return {**user, "workspace": brand["workspace"],
                "brand": {k: brand[k] for k in ("id", "name", "profile")}}

    def verify_token(self, token: str) -> Optional[Dict[str, Any]]:
        user = self._token_user(token)
        if not user:
            return None
        is_brand, brand = self.brands.of_session(token, user["email"])
        if is_brand and not brand:
            return None
        return self._for_session(user, brand)

    def _token_user(self, token: str) -> Optional[Dict[str, Any]]:
        if not token:
            return None
        email = None
        if self.engine == "postgresql":
            conn = self._get_pg_conn()
            rows = conn.run("SELECT email FROM studio_sessions WHERE token = :token", token=token)
            conn.close()
            if rows:
                email = rows[0][0]
        else:
            conn = self._get_sqlite_conn()
            c = conn.cursor()
            c.execute("SELECT email FROM studio_sessions WHERE token = ?", (token,))
            row = c.fetchone()
            conn.close()
            if row:
                email = row[0]

        if not email:
            return None

        if self.engine == "postgresql":
            conn = self._get_pg_conn()
            rows = conn.run("SELECT id, email, name, role FROM studio_users WHERE email = :email", email=email)
            conn.close()
            if rows:
                r = rows[0]
                return {"id": r[0], "email": r[1], "name": r[2], "role": r[3], "dbEngine": self.engine}
        else:
            conn = self._get_sqlite_conn()
            c = conn.cursor()
            c.execute("SELECT id, email, name, role FROM studio_users WHERE email = ?", (email,))
            row = c.fetchone()
            conn.close()
            if row:
                return {"id": row["id"], "email": row["email"], "name": row["name"], "role": row["role"], "dbEngine": self.engine}
        return None

    def logout(self, token: str) -> bool:
        if not token:
            return True
        self.brands.close_session(token)
        if self.engine == "postgresql":
            conn = self._get_pg_conn()
            conn.run("DELETE FROM studio_sessions WHERE token = :token", token=token)
            conn.close()
        else:
            conn = self._get_sqlite_conn()
            c = conn.cursor()
            c.execute("DELETE FROM studio_sessions WHERE token = ?", (token,))
            conn.commit()
            conn.close()
        return True

    def save_project(self, email: str, project_data: Any) -> bool:
        content = json.dumps(project_data) if not isinstance(project_data, str) else project_data
        if self.engine == "postgresql":
            conn = self._get_pg_conn()
            conn.run("""
                INSERT INTO studio_projects (email, project_json, updated_at)
                VALUES (:email, :content, CURRENT_TIMESTAMP)
                ON CONFLICT (email) DO UPDATE 
                SET project_json = :content, updated_at = CURRENT_TIMESTAMP
            """, email=email, content=content)
            conn.close()
        else:
            conn = self._get_sqlite_conn()
            c = conn.cursor()
            c.execute("""
                INSERT INTO studio_projects (email, project_json, updated_at)
                VALUES (?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT (email) DO UPDATE 
                SET project_json = excluded.project_json, updated_at = CURRENT_TIMESTAMP
            """, (email, content))
            conn.commit()
            conn.close()
        return True

    def get_project(self, email: str) -> Optional[Any]:
        raw = None
        if self.engine == "postgresql":
            conn = self._get_pg_conn()
            rows = conn.run("SELECT project_json FROM studio_projects WHERE email = :email", email=email)
            conn.close()
            if rows:
                raw = rows[0][0]
        else:
            conn = self._get_sqlite_conn()
            c = conn.cursor()
            c.execute("SELECT project_json FROM studio_projects WHERE email = ?", (email,))
            row = c.fetchone()
            conn.close()
            if row:
                raw = row["project_json"]
        if raw:
            try:
                return json.loads(raw)
            except Exception:
                return raw
        return None

    def create_project_version(self, email: str, project_data: Any, label: Optional[str] = None) -> Dict[str, Any]:
        content = json.dumps(project_data) if not isinstance(project_data, str) else project_data
        layer_count = 0
        try:
            parsed = json.loads(content) if isinstance(content, str) else project_data
            layer_count = len(parsed.get("layers", [])) if isinstance(parsed, dict) else 0
        except Exception:
            layer_count = 0
        now_iso = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")
        v_label = label or f"Version {now_iso}"

        version_id = None
        if self.engine == "postgresql":
            conn = self._get_pg_conn()
            rows = conn.run("""
                INSERT INTO studio_project_versions (email, version_label, layer_count, project_json, created_at)
                VALUES (:email, :label, :layers, :content, CURRENT_TIMESTAMP)
                RETURNING id, created_at
            """, email=email, label=v_label, layers=layer_count, content=content)
            if rows:
                version_id = rows[0][0]
            conn.run("""
                DELETE FROM studio_project_versions
                WHERE email = :email AND id NOT IN (
                    SELECT id FROM studio_project_versions WHERE email = :email ORDER BY id DESC LIMIT 30
                )
            """, email=email)
            conn.close()
        else:
            conn = self._get_sqlite_conn()
            c = conn.cursor()
            c.execute("""
                INSERT INTO studio_project_versions (email, version_label, layer_count, project_json, created_at)
                VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
            """, (email, v_label, layer_count, content))
            version_id = c.lastrowid
            c.execute("""
                DELETE FROM studio_project_versions
                WHERE email = ? AND id NOT IN (
                    SELECT id FROM studio_project_versions WHERE email = ? ORDER BY id DESC LIMIT 30
                )
            """, (email, email))
            conn.commit()
            conn.close()

        return {
            "id": version_id,
            "versionLabel": v_label,
            "layerCount": layer_count,
            "createdAt": now_iso
        }

    def list_project_versions(self, email: str) -> List[Dict[str, Any]]:
        versions = []
        if self.engine == "postgresql":
            conn = self._get_pg_conn()
            rows = conn.run("""
                SELECT id, version_label, layer_count, created_at
                FROM studio_project_versions
                WHERE email = :email
                ORDER BY id DESC
                LIMIT 30
            """, email=email)
            conn.close()
            for r in rows:
                versions.append({
                    "id": r[0],
                    "versionLabel": r[1],
                    "layerCount": r[2],
                    "createdAt": str(r[3])
                })
        else:
            conn = self._get_sqlite_conn()
            c = conn.cursor()
            c.execute("""
                SELECT id, version_label, layer_count, created_at
                FROM studio_project_versions
                WHERE email = ?
                ORDER BY id DESC
                LIMIT 30
            """, (email,))
            rows = c.fetchall()
            conn.close()
            for r in rows:
                versions.append({
                    "id": r["id"],
                    "versionLabel": r["version_label"],
                    "layerCount": r["layer_count"],
                    "createdAt": str(r["created_at"])
                })
        return versions

    def get_project_version(self, email: str, version_id: int) -> Optional[Any]:
        raw = None
        if self.engine == "postgresql":
            conn = self._get_pg_conn()
            rows = conn.run("""
                SELECT project_json FROM studio_project_versions
                WHERE email = :email AND id = :id
            """, email=email, id=version_id)
            conn.close()
            if rows:
                raw = rows[0][0]
        else:
            conn = self._get_sqlite_conn()
            c = conn.cursor()
            c.execute("""
                SELECT project_json FROM studio_project_versions
                WHERE email = ? AND id = ?
            """, (email, version_id))
            row = c.fetchone()
            conn.close()
            if row:
                raw = row["project_json"]
        if raw:
            try:
                return json.loads(raw)
            except Exception:
                return raw
        return None

    def save_brand_assets(self, email: str, assets: List[Any]) -> bool:
        content = json.dumps(assets)
        if self.engine == "postgresql":
            conn = self._get_pg_conn()
            conn.run("""
                INSERT INTO studio_brand_assets (email, assets_json, updated_at)
                VALUES (:email, :content, CURRENT_TIMESTAMP)
                ON CONFLICT (email) DO UPDATE 
                SET assets_json = :content, updated_at = CURRENT_TIMESTAMP
            """, email=email, content=content)
            conn.close()
        else:
            conn = self._get_sqlite_conn()
            c = conn.cursor()
            c.execute("""
                INSERT INTO studio_brand_assets (email, assets_json, updated_at)
                VALUES (?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT (email) DO UPDATE 
                SET assets_json = excluded.assets_json, updated_at = CURRENT_TIMESTAMP
            """, (email, content))
            conn.commit()
            conn.close()
        return True

    def get_brand_assets(self, email: str) -> List[Any]:
        raw = None
        if self.engine == "postgresql":
            conn = self._get_pg_conn()
            rows = conn.run("SELECT assets_json FROM studio_brand_assets WHERE email = :email", email=email)
            conn.close()
            if rows:
                raw = rows[0][0]
        else:
            conn = self._get_sqlite_conn()
            c = conn.cursor()
            c.execute("SELECT assets_json FROM studio_brand_assets WHERE email = ?", (email,))
            row = c.fetchone()
            conn.close()
            if row:
                raw = row["assets_json"]
        if raw:
            try:
                return json.loads(raw)
            except Exception:
                return []
        return []


db = DatabaseAdapter()
