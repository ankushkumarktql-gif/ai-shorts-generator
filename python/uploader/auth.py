import os
import sys
import json
import logging
from pathlib import Path
from google_auth_oauthlib.flow import InstalledAppFlow
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build

# Add project root to sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
sys.path.append(str(root_dir))

import config

logger = logging.getLogger("YouTubeAuth")

class YouTubeAuth:
    SCOPES = [
        "https://www.googleapis.com/auth/youtube.upload",
        "https://www.googleapis.com/auth/youtube.readonly"
    ]
    
    def __init__(self):
        self.credentials_dir = config.BASE_DIR / "credentials"
        self.tokens_dir = config.BASE_DIR / "tokens"
        self.logs_dir = config.BASE_DIR / "upload_logs"
        
        # Ensure folders exist
        self.credentials_dir.mkdir(parents=True, exist_ok=True)
        self.tokens_dir.mkdir(parents=True, exist_ok=True)
        self.logs_dir.mkdir(parents=True, exist_ok=True)
        
        self.client_secrets_path = self.credentials_dir / "client_secrets.json"
        self.token_path = self.tokens_dir / "youtube_token.json"
        
    def check_connection(self):
        """Checks if a valid token exists or can be refreshed without raising re-auth prompts."""
        if not self.token_path.exists():
            return None
        try:
            creds = Credentials.from_authorized_user_file(str(self.token_path), self.SCOPES)
            if creds and creds.valid:
                return creds
            if creds and creds.expired and creds.refresh_token:
                logger.info("Access token expired. Attempting silent refresh...")
                creds.refresh(Request())
                self.save_credentials(creds)
                return creds
        except Exception as e:
            logger.warning(f"Connection check failed: {e}")
        return None

    def get_credentials(self, allow_prompt=True):
        """
        Gets valid user credentials. Refreshes if expired.
        Launches browser flow on first connection or if refresh token is invalid.
        """
        creds = self.check_connection()
        if creds:
            return creds
            
        if not allow_prompt:
            raise PermissionError("YouTube channel not connected. Re-authentication required.")
            
        # Request new authorization via browser flow
        if not self.client_secrets_path.exists():
            raise FileNotFoundError(
                f"Google OAuth client secrets not found at: {self.client_secrets_path.resolve()}\n"
                "Please download client_secrets.json from Google Developer Console and place it in the credentials/ folder."
            )
            
        logger.info("Starting authentication flow...")
        flow = InstalledAppFlow.from_client_secrets_file(
            str(self.client_secrets_path), 
            self.SCOPES
        )
        # This opens the browser automatically
        creds = flow.run_local_server(port=0, prompt="select_account")
        self.save_credentials(creds)
        return creds

    def save_credentials(self, creds):
        """Saves Google credentials to tokens/youtube_token.json."""
        try:
            with open(self.token_path, "w", encoding="utf-8") as f:
                f.write(creds.to_json())
            logger.info(f"OAuth credentials saved successfully to: {self.token_path}")
        except Exception as e:
            logger.error(f"Failed to save credentials file: {e}")

    def clear_credentials(self):
        """Removes the stored token file to allow reconnecting."""
        if self.token_path.exists():
            try:
                os.remove(self.token_path)
                logger.info("Cleared stored YouTube credentials.")
                return True
            except Exception as e:
                logger.error(f"Failed to clear credentials: {e}")
        return False

    def get_channel_info(self, creds=None):
        """
        Fetches the authenticated user's YouTube Channel details:
        Name, ID, and Profile Picture.
        """
        try:
            if not creds:
                creds = self.check_connection()
                if not creds:
                    return {"connected": False, "error": "Not connected."}
            
            youtube = build("youtube", "v3", credentials=creds)
            request = youtube.channels().list(
                part="snippet",
                mine=True
            )
            response = request.execute()
            
            if "items" in response and len(response["items"]) > 0:
                channel = response["items"][0]
                snippet = channel.get("snippet", {})
                thumbnails = snippet.get("thumbnails", {})
                profile_pic = thumbnails.get("default", {}).get("url", "")
                if "high" in thumbnails:
                    profile_pic = thumbnails["high"]["url"]
                
                return {
                    "connected": True,
                    "channel_name": snippet.get("title", "Unknown Channel"),
                    "channel_id": channel.get("id", ""),
                    "profile_picture": profile_pic
                }
        except Exception as e:
            logger.error(f"Failed to retrieve channel info: {e}")
            
        return {
            "connected": False,
            "error": "Failed to retrieve channel information."
        }

if __name__ == "__main__":
    # Disable general logging outputs to allow clean JSON parsing of stdout by backend server
    import argparse
    parser = argparse.ArgumentParser(description="YouTube Authentication CLI Tool")
    parser.add_argument("--reconnect", action="store_true", help="Clear existing credentials and reconnect channel")
    parser.add_argument("--info", action="store_true", help="Display connected channel details")
    
    args = parser.parse_args()
    auth = YouTubeAuth()
    
    output = {"connected": False}
    
    try:
        if args.reconnect:
            auth.clear_credentials()
            # Force trigger browser login
            creds = auth.get_credentials(allow_prompt=True)
            output = auth.get_channel_info(creds)
        elif args.info:
            creds = auth.check_connection()
            if creds:
                output = auth.get_channel_info(creds)
            else:
                output = {"connected": False, "error": "No cached credentials."}
        else:
            # Default to checking info silently
            creds = auth.check_connection()
            if creds:
                output = auth.get_channel_info(creds)
            else:
                output = {"connected": False, "error": "No cached credentials."}
    except Exception as e:
        output = {"connected": False, "error": str(e)}
        
    print(json.dumps(output))
