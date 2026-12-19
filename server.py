import http.server
import socketserver
import os
import json
import urllib.request
import urllib.parse
import urllib.error
import time
from collections import defaultdict, deque

PORT = 3000
MAX_BODY_BYTES = 4_000_000
MAX_TEXT_CHARS = 120_000
MAX_IMAGES = 5
ALLOWED_IMAGE_MIME_TYPES = {'image/jpeg', 'image/png', 'image/webp'}
_rate_buckets = defaultdict(deque)

SYSTEM_INSTRUCTION = """You are an expert ATS Resume Parsing Engine. Your job is to extract all information from the provided raw resume into a strictly structured, clean JSON object.

Follow these critical extraction rules:
1. Fix OCR, kerning, and line-wrapping errors (e.g. "Mar 202 3" -> "Mar 2023", "Pharmacolog y" -> "Pharmacology", "completenes s" -> "completeness").
2. Experience: Extract every job with exact job title, company name, location, and dates (e.g. "Nov 2023 - Present").
3. Bullets: Each bullet must be an individual, complete, clean accomplishment statement. Do NOT combine multiple bullets into one. Do NOT split a single sentence across bullets. Never include repeated job titles inside bullet text.
4. Skills: Accurately categorize all skills into:
   - technical: programming languages, algorithms, data engineering, libraries
   - domain: business domains (e.g. Inventory Analytics, Pharmacovigilance, Supply Chain)
   - tools: software, platforms, cloud tools (e.g. Power BI, Snowflake, Argus Safety)
   - soft: leadership, collaboration, problem-solving
5. Projects: Extract notable personal, academic, or key projects with name, role, tech stack, and accomplishment bullets.
6. Education: Extract degrees, institutions, locations, and graduation years.
7. Certifications: Extract certification names, issuing bodies, and dates.
8. Output ONLY the JSON matching this exact schema:
{
  "name": "Candidate Full Name",
  "targetTitle": "Current or Target Professional Title",
  "email": "candidate email",
  "phone": "candidate phone",
  "location": "City, State/Country",
  "linkedin": "LinkedIn URL or handle",
  "github": "GitHub URL or handle",
  "portfolio": "Portfolio/Website URL",
  "summary": "Executive / Professional Summary paragraph",
  "skills": {
    "technical": ["Skill 1", "Skill 2"],
    "domain": ["Domain 1", "Domain 2"],
    "tools": ["Tool 1", "Tool 2"],
    "soft": ["Soft Skill 1"]
  },
  "experience": [
    {
      "title": "Job Title",
      "company": "Company Name",
      "location": "City, Country",
      "period": "Start Date - End Date",
      "bullets": [
        "Accomplishment bullet 1",
        "Accomplishment bullet 2"
      ]
    }
  ],
  "projects": [
    {
      "name": "Project Name",
      "role": "Role / Lead",
      "link": "URL",
      "techStack": "Technologies used",
      "description": "Brief description",
      "bullets": [
        "Project bullet 1"
      ]
    }
  ],
  "education": [
    {
      "degree": "Degree and Major",
      "institution": "Institution Name",
      "location": "City, State",
      "year": "Graduation Year"
    }
  ],
  "certifications": [
    {
      "name": "Certification Name",
      "issuer": "Issuing Body",
      "year": "Year"
    }
  ]
}"""

class ResuCraftHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    def _allowed_origin(self):
        origin = self.headers.get('Origin', '')
        if not origin:
            return ''
        parsed = urllib.parse.urlparse(origin)
        if parsed.scheme == 'http' and parsed.hostname in ('localhost', '127.0.0.1', '::1'):
            return origin
        return None

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        origin = self._allowed_origin()
        if origin:
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Vary', 'Origin')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, x-gemini-key')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        super().end_headers()

    def list_directory(self, path):
        self.send_error(404, 'Not found')
        return None

    def do_GET(self):
        path = urllib.parse.unquote(urllib.parse.urlparse(self.path).path)
        blocked_prefixes = ('/.git/', '/scratch/', '/tests/', '/netlify/', '/api/')
        if path.startswith(blocked_prefixes) or path in ('/server.py', '/package.json'):
            self.send_error(404, 'Not found')
            return
        return super().do_GET()

    def _rate_limited(self):
        now = time.time()
        bucket = _rate_buckets[self.client_address[0]]
        while bucket and now - bucket[0] > 600:
            bucket.popleft()
        if len(bucket) >= 30:
            return True
        bucket.append(now)
        return False

    def _send_json(self, status, payload):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps(payload).encode('utf-8'))

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_POST(self):
        if self._allowed_origin() is None:
            self._send_json(403, {"success": False, "error": "ORIGIN_NOT_ALLOWED", "message": "Origin not allowed."})
            return
        if self._rate_limited():
            self._send_json(429, {"success": False, "error": "RATE_LIMITED", "message": "Too many AI requests."})
            return
        # Support both Netlify function path and /api redirect
        path = self.path.split('?')[0]
        if path in ('/.netlify/functions/parse-resume', '/api/parse-resume'):
            try:
                content_length = int(self.headers.get('Content-Length', 0))
            except ValueError:
                content_length = -1
            if content_length < 0 or content_length > MAX_BODY_BYTES:
                self._send_json(413, {"success": False, "error": "PAYLOAD_TOO_LARGE", "message": "Request payload is too large."})
                return
            post_body = self.rfile.read(content_length)
            
            try:
                data = json.loads(post_body.decode('utf-8'))
                if not isinstance(data, dict):
                    raise ValueError('object required')
            except Exception:
                self._send_json(400, {"success": False, "error": "INVALID_JSON", "message": "Request body must be a JSON object."})
                return

            api_key = (self.headers.get('x-gemini-key') or os.environ.get('GEMINI_API_KEY') or '').strip()
            if not api_key or not api_key.strip():
                self.send_response(401)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                res = {
                    "success": False,
                    "error": "NO_API_KEY",
                    "message": "Gemini API key is not configured. Please set GEMINI_API_KEY in your environment, or enter your free Google AI Studio key in the ResuCraft settings."
                }
                self.wfile.write(json.dumps(res).encode('utf-8'))
                return

            text = data.get('text', '')
            images = data.get('images', [])
            if not isinstance(text, str) or len(text) > MAX_TEXT_CHARS or not isinstance(images, list) or len(images) > MAX_IMAGES:
                self._send_json(400, {"success": False, "error": "INVALID_PAYLOAD", "message": "Resume payload is invalid or too large."})
                return
            for img in images:
                if not isinstance(img, dict) or img.get('mimeType') not in ALLOWED_IMAGE_MIME_TYPES or not isinstance(img.get('data'), str) or len(img['data']) > 1_500_000:
                    self._send_json(400, {"success": False, "error": "INVALID_PAYLOAD", "message": "Image payload is invalid or too large."})
                    return

            parts = [{"text": SYSTEM_INSTRUCTION}]
            if text:
                parts.append({"text": f"RAW RESUME CONTENT TO EXTRACT:\n\n{text}"})

            if isinstance(images, list):
                for img in images:
                    if isinstance(img, dict) and img.get('data') and img.get('mimeType'):
                        clean_b64 = img['data'].split('base64,')[-1]
                        parts.append({
                            "inlineData": {
                                "mimeType": img['mimeType'],
                                "data": clean_b64
                            }
                        })

            gemini_payload = {
                "contents": [{"parts": parts}],
                "generationConfig": {
                    "temperature": 0.1,
                    "responseMimeType": "application/json"
                }
            }

            candidate_endpoints = [
                'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
                'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent',
                'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent',
                'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-lite:generateContent'
            ]
            try:
                list_req = urllib.request.Request(
                    "https://generativelanguage.googleapis.com/v1beta/models",
                    headers={'x-goog-api-key': api_key}
                )
                with urllib.request.urlopen(list_req, timeout=10) as lr:
                    ldata = json.loads(lr.read().decode('utf-8'))
                    for m in ldata.get('models', []):
                        mname = m.get('name', '').lower()
                        if 'generateContent' in m.get('supportedGenerationMethods', []) and 'flash' in mname and not any(x in mname for x in ('-tts', '-image', '-audio', 'robotics', 'embedding', 'aqa')):
                            u = f"https://generativelanguage.googleapis.com/v1beta/{m['name']}:generateContent"
                            if u not in candidate_endpoints:
                                candidate_endpoints.append(u)
            except Exception:
                pass

            parsed_resume = None
            used_model = "gemini-1.5-flash"
            last_err_msg = ""
            last_status = 502

            for base_url in candidate_endpoints:
                req = urllib.request.Request(
                    base_url,
                    data=json.dumps(gemini_payload).encode('utf-8'),
                    headers={'Content-Type': 'application/json', 'x-goog-api-key': api_key}
                )
                try:
                    with urllib.request.urlopen(req, timeout=30) as resp:
                        resp_data = json.loads(resp.read().decode('utf-8'))
                        candidate = resp_data.get('candidates', [{}])[0]
                        raw_text = candidate.get('content', {}).get('parts', [{}])[0].get('text', '')
                        parsed_resume = json.loads(raw_text)
                        import re
                        m = re.search(r'models/([^:]+)', base_url)
                        if m:
                            used_model = m.group(1)
                        break
                except urllib.error.HTTPError as e:
                    err_body = e.read().decode('utf-8', errors='ignore')
                    err_msg = f"Gemini API error: HTTP {e.code}"
                    try:
                        p = json.loads(err_body)
                        if 'error' in p and 'message' in p['error']:
                            err_msg = p['error']['message']
                    except Exception:
                        pass
                    last_err_msg = err_msg
                    last_status = e.code
                    if e.code in (400, 401, 403, 429):
                        break
                except Exception as ex:
                    last_err_msg = str(ex)

            if parsed_resume is not None:
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                res = {
                    "success": True,
                    "model": used_model,
                    "data": parsed_resume
                }
                self.wfile.write(json.dumps(res).encode('utf-8'))
            else:
                self.send_response(last_status if last_status >= 400 else 502)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                res = {
                    "success": False,
                    "error": "GEMINI_API_ERROR",
                    "message": last_err_msg or "Failed to query Gemini model."
                }
                self.wfile.write(json.dumps(res).encode('utf-8'))
            return
        else:
            self.send_response(404)
            self.end_headers()

if __name__ == '__main__':
    socketserver.TCPServer.allow_reuse_address = True
    root = os.path.dirname(os.path.abspath(__file__))
    public = os.path.join(root, 'public')
    os.chdir(public if os.path.isdir(public) else root)
    with socketserver.TCPServer(("127.0.0.1", PORT), ResuCraftHTTPRequestHandler) as httpd:
        print(f"ResuCraft AI server running at http://localhost:{PORT} (No-Cache + Serverless Functions Proxy)")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
