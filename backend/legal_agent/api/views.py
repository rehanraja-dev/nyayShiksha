import os
import json
import requests
from dotenv import load_dotenv
from rest_framework.decorators import api_view
from rest_framework.response import Response

load_dotenv()

# For testing you had this direct URL; replace with env var in production
N8N_WEBHOOK_URL="https://rehan2671995.app.n8n.cloud/webhook/legal-agent-prototype"
N8N_WEBHOOK_SECRET = os.getenv("N8N_WEBHOOK_SECRET")


def find_reply_recursively(obj):
    """Search for a 'reply'-like field recursively inside nested dicts/lists."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k in ("reply", "answer", "message", "response"):
                return v
            found = find_reply_recursively(v)
            if found:
                return found
    elif isinstance(obj, list):
        for item in obj:
            found = find_reply_recursively(item)
            if found:
                return found
    return None


@api_view(["POST"])
def query_view(request):
    """Handle user query and forward it to n8n webhook with robust parsing."""
    # Debug: show what we received
    print("Received raw request.data repr:", repr(request.data))
    print("Received request.data type:", type(request.data))

    user_query = request.data.get("query", "")

    # Debug: show raw user_query
    print("user_query repr:", repr(user_query), "type:", type(user_query))

    # If frontend sent an object/dict/list, try to extract a meaningful string
    if isinstance(user_query, dict):
        # Prefer explicit 'text' field if present, else stringify
        if "text" in user_query and isinstance(user_query["text"], str):
            user_query = user_query["text"]
        else:
            # stringify dict to send as readable JSON string (avoid [object Object])
            try:
                user_query = json.dumps(user_query, ensure_ascii=False)
            except Exception:
                user_query = str(user_query)
    elif isinstance(user_query, list):
        try:
            user_query = json.dumps(user_query, ensure_ascii=False)
        except Exception:
            user_query = str(user_query)

    # Final ensure it's a string and trimmed
    user_query = str(user_query).strip()

    if not user_query:
        return Response({"answer": "⚠️ No query provided."}, status=400)

    # Prepare headers and payload
    headers = {"Content-Type": "application/json"}
    if N8N_WEBHOOK_SECRET:
        headers["x-api-key"] = N8N_WEBHOOK_SECRET

    payload = {"query": user_query}
    print("Forwarding payload to n8n:", payload)

    try:
        res = requests.post(N8N_WEBHOOK_URL, json=payload, headers=headers, timeout=60)
    except requests.RequestException as exc:
        print("Request to n8n failed:", exc)
        return Response({"answer": f"⚠️ Failed to contact n8n: {str(exc)}"}, status=502)

    # Debug prints
    print("n8n status_code:", res.status_code)
    print("n8n text repr (truncated):", repr(res.text)[:1000])
    print("n8n content bytes length:", len(res.content) if res.content else 0)

    answer = None

    if res.status_code == 200:
        # Try to parse JSON first
        try:
            data = res.json()
            print("n8n returned JSON; top-level type:", type(data))
        except ValueError:
            # Not JSON
            print("n8n response is not JSON; returning raw text")
            answer = res.text or "⚠️ Unexpected response format."
        else:
            # If data is dict, check common keys first
            if isinstance(data, dict):
                # direct common keys
                for key in ("reply", "answer", "message", "response"):
                    if key in data:
                        answer = data.get(key)
                        break

                # If not found, handle malformed case where key itself is a stringified JSON
                if not answer:
                    try:
                        first_key = next(iter(data))
                        print("First key repr:", repr(first_key))
                        # If first_key looks like a JSON string, try parsing it
                        if isinstance(first_key, str) and first_key.strip().startswith("{"):
                            try:
                                parsed = json.loads(first_key)
                                if isinstance(parsed, dict) and parsed.get("reply"):
                                    answer = parsed.get("reply")
                            except Exception:
                                # ignore parse error here; will try other fallbacks
                                pass

                        # If still no answer, try to drill into nested common structure
                        if not answer:
                            first_value = data.get(first_key)
                            if isinstance(first_value, dict):
                                # common pattern: content.parts[0].text
                                answer = (
                                    first_value.get("content", {})
                                               .get("parts", [{}])[0]
                                               .get("text")
                                )

                        # Final recursive search fallback
                        if not answer:
                            answer = find_reply_recursively(data)
                    except StopIteration:
                        # empty dict
                        pass
            else:
                # data is list or other; search recursively
                answer = find_reply_recursively(data)

            # Ensure answer is string if found
            if isinstance(answer, (dict, list)):
                try:
                    answer = json.dumps(answer, ensure_ascii=False)
                except Exception:
                    answer = str(answer)

            # Last resort
            if not answer:
                answer = res.text or "⚠️ No reply from agent."
    else:
        answer = f"⚠️ Error {res.status_code} from n8n."

    # Final debug
    print("Final extracted answer repr:", repr(answer)[:2000])

    return Response({"answer": answer})




