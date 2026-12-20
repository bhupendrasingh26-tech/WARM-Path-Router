import os
import sys
from pathlib import Path

from flask import Flask, Response, request
from flask_cors import CORS

# Support running both `python local_server.py` (from backend/)
# and `python backend/local_server.py` (from repo root).
BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from lambda_handler import lambda_handler  # noqa: E402

app = Flask(__name__)
CORS(app)


@app.route("/", defaults={"subpath": ""}, methods=["GET", "POST", "OPTIONS"])
@app.route("/<path:subpath>", methods=["GET", "POST", "OPTIONS"])
def proxy_to_lambda(subpath: str) -> Response:  # noqa: ARG001
    event = {
        "requestContext": {
            "http": {
                "method": request.method,
                "path": request.path,
            }
        },
        "body": request.get_data(as_text=True) or "",
        "headers": dict(request.headers),
    }

    result = lambda_handler(event, None) or {}
    status_code = int(result.get("statusCode", 200))
    body = result.get("body", "")
    headers = dict(result.get("headers") or {})

    return Response(body, status=status_code, headers=headers)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "3000"))
    print(f"Warm Route Planner local API on http://localhost:{port}", flush=True)
    app.run(host="0.0.0.0", port=port, debug=False)
