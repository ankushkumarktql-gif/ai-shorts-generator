import os
import logging
from pathlib import Path
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# Project Root Directory
BASE_DIR = Path(__file__).resolve().parent

# Configurable Paths
TEMP_DIR = Path(os.getenv("TEMP_DIR", BASE_DIR / "temp"))
OUTPUT_DIR = Path(os.getenv("OUTPUT_DIR", BASE_DIR / "output"))
LOGS_DIR = Path(os.getenv("LOGS_DIR", BASE_DIR / "logs"))
SCHEDULE_FILE = OUTPUT_DIR / "schedule.json"

# Ensure directories exist
TEMP_DIR.mkdir(parents=True, exist_ok=True)
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
LOGS_DIR.mkdir(parents=True, exist_ok=True)

# API Keys & Configurations
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_API_KEY_1 = os.getenv("GROQ_API_KEY_1", "")
GROQ_API_KEY_2 = os.getenv("GROQ_API_KEY_2", "")
GROQ_API_KEY_3 = os.getenv("GROQ_API_KEY_3", "")
GROQ_MODEL = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")

# Core Processing Constants
MAX_SHORT_DURATION_SECONDS = 60
DEFAULT_ASPECT_RATIO = "9:16"
WHISPER_MODEL_SIZE = "base"
USE_GPU = os.getenv("USE_GPU", "True").lower() == "true"
UPLOAD_VISIBILITY = os.getenv("UPLOAD_VISIBILITY", "scheduled").lower()


# Setup Logger Config
def setup_logging():
    log_file = LOGS_DIR / "pipeline.log"
    
    # Configure root logger
    logging.basicConfig(
        level=logging.INFO,
        format="[%(asctime)s] [%(levelname)s] [%(name)s] %(message)s",
        handlers=[
            logging.FileHandler(log_file, encoding="utf-8"),
            logging.StreamHandler()
        ]
    )
    
    # Set helper logging levels
    logging.getLogger("urllib3").setLevel(logging.WARNING)
    logging.getLogger("google").setLevel(logging.WARNING)

# Initialize logging system
setup_logging()
logger = logging.getLogger("Config")
logger.info("Logging system initialized. Outputting to logs/pipeline.log")

def validate_config():
    """Validates configuration parameters."""
    has_any = (
        GROQ_API_KEY or 
        GROQ_API_KEY_1 or 
        GROQ_API_KEY_2 or 
        GROQ_API_KEY_3
    )
    if not has_any:
        error_msg = "Groq API Key not found. Please add GROQ_API_KEY to your .env file."
        logger.error(error_msg)
        raise ValueError(error_msg)
    return True

# Run validation on import
validate_config()
