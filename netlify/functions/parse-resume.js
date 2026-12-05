/**
 * Netlify Serverless Function: parse-resume.js
 * 
 * Uses Google Gemini 1.5 Flash to semantically parse complex, multi-column,
 * Canva, or scanned resumes into ResuCraft's high-precision JSON schema.
 * 
 * Environment Variable: GEMINI_API_KEY (configured in Netlify Site Configuration)
 * Also supports client-supplied key via 'x-gemini-key' header or body 'apiKey' for local/self-hosted use.
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, x-gemini-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json'
};

const SYSTEM_INSTRUCTION = `You are an expert ATS Resume Parsing Engine. Your job is to extract all information from the provided raw resume into a strictly structured, clean JSON object.

Follow these critical extraction rules:
1. Fix OCR, kerning, and line-wrapping errors (e.g. "Mar 202 3" -> "Mar 2023", "Pharmacolog y" -> "Pharmacology", "completenes s" -> "completeness", "G A G A N A" -> "GAGANA").
2. STRICT GROUNDING: Extract ONLY facts, job titles, employers, metrics, skills, projects, certifications, and education explicitly present in the resume. NEVER invent or infer missing employers, degrees, skills, or numbers.
3. Experience: Extract every job with exact job title, company name, location, and dates (e.g. "Nov 2023 - Present").
4. Bullets: Each bullet must be an individual, complete, clean accomplishment statement. Do NOT combine multiple bullets into one. Do NOT split a single sentence across bullets. Never include repeated job titles inside bullet text.
5. Skills: Group explicitly stated skills accurately into clean category arrays (preserving domain categories like Clinical, Pharmacovigilance, Finance, Cloud, Linux, DevOps, Languages, Programming, Tools, Soft Skills — do NOT invent tech terms for non-tech resumes).
6. Projects: Extract notable personal, academic, or key projects with exact project name, date/role, tech stack, and accomplishment bullets.
7. Education: Extract degrees/certifications/schooling (including Engineering, PUC/12th, High School/10th, CGPA/percentage), institutions, locations, and graduation years.
8. Certifications: Extract certification names, issuing bodies, courses, and training summaries without breaking multi-line sentences into fragments.
9. Output ONLY the raw JSON object matching this exact schema:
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
}`;

exports.handler = async function(event, context) {
  // Handle CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: ''
    };
  }

  // Only allow POST
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: CORS_HEADERS,
      body: JSON.stringify({ success: false, error: 'METHOD_NOT_ALLOWED', message: 'Method Not Allowed' })
    };
  }

  try {
    const payload = JSON.parse(event.body || '{}');
    const apiKey = payload.apiKey || event.headers['x-gemini-key'] || process.env.GEMINI_API_KEY;

    if (!apiKey || apiKey.trim() === '') {
      return {
        statusCode: 401,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          success: false,
          error: 'NO_API_KEY',
          message: 'Gemini API key is not configured. Please set GEMINI_API_KEY in your Netlify Site Configuration (Environment variables), or enter your free Google AI Studio key in the ResuCraft settings.'
        })
      };
    }

    const { text, images } = payload;
    if (!text && (!images || images.length === 0)) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          success: false,
          error: 'EMPTY_INPUT',
          message: 'No resume text or images were provided for extraction.'
        })
      };
    }

    // Build Gemini multimodal parts
    const parts = [
      { text: SYSTEM_INSTRUCTION }
    ];

    if (text) {
      parts.push({ text: `RAW RESUME CONTENT TO EXTRACT:\n\n${text}` });
    }

    if (Array.isArray(images) && images.length > 0) {
      for (const img of images) {
        if (img.data && img.mimeType) {
          parts.push({
            inlineData: {
              mimeType: img.mimeType,
              data: img.data.replace(/^data:[^;]+;base64,/, '')
            }
          });
        }
      }
    }

    // Fast Flash models first (skip upfront ListModels latency; disable Gemini 2.5 thinking latency for fast <2.5s extraction)
    const candidateEndpoints = [
      { url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', thinkingZero: true },
      { url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent', thinkingZero: true },
      { url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent', thinkingZero: false },
      { url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-lite:generateContent', thinkingZero: false }
    ];

    let response = null;
    let lastErrMsg = '';
    let usedModel = 'gemini-2.5-flash';

    const tryEndpoint = async (endpointObj) => {
      const geminiUrl = `${endpointObj.url}?key=${encodeURIComponent(apiKey.trim())}`;
      const genConfig = {
        temperature: 0.1,
        maxOutputTokens: 8192,
        responseMimeType: 'application/json'
      };
      if (endpointObj.thinkingZero) {
        genConfig.thinkingConfig = { thinkingBudget: 0 };
      }
      const fetchOpts = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: genConfig
        })
      };
      if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
        fetchOpts.signal = AbortSignal.timeout(7500);
      }
      return fetch(geminiUrl, fetchOpts);
    };

    for (const endpointObj of candidateEndpoints) {
      try {
        const res = await tryEndpoint(endpointObj);
        if (res.ok) {
          response = res;
          const match = endpointObj.url.match(/models\/([^:]+)/);
          if (match) usedModel = match[1];
          break;
        }

        const errText = await res.text();
        let errMsg = `HTTP ${res.status}`;
        try {
          const parsedErr = JSON.parse(errText);
          if (parsedErr.error && parsedErr.error.message) {
            errMsg = parsedErr.error.message;
          }
        } catch (e) {}

        lastErrMsg = errMsg;

        // If invalid key / unauthorized / rate limit, return immediately without retrying remaining models
        if (res.status === 401 || res.status === 403 || res.status === 429) {
          return {
            statusCode: res.status,
            headers: CORS_HEADERS,
            body: JSON.stringify({
              success: false,
              error: 'GEMINI_API_ERROR',
              message: errMsg
            })
          };
        }
      } catch (networkErr) {
        lastErrMsg = networkErr.message;
      }
    }

    // Dynamic ListModels fallback ONLY if all hardcoded candidate models failed
    if (!response) {
      try {
        const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey.trim())}`);
        if (listRes.ok) {
          const listData = await listRes.json();
          const dynModels = (listData.models || [])
            .filter(m => {
              const name = (m.name || '').toLowerCase();
              const methods = m.supportedGenerationMethods || [];
              return methods.includes('generateContent') &&
                name.includes('gemini') &&
                !/-(tts|image|audio|robotics|computer-use|live)/.test(name) &&
                !name.includes('embedding') &&
                !name.includes('aqa');
            })
            .slice(0, 2)
            .map(m => ({ url: `https://generativelanguage.googleapis.com/v1beta/${m.name}:generateContent`, thinkingZero: m.name.includes('2.5') }));
          for (const dynObj of dynModels) {
            const res = await tryEndpoint(dynObj);
            if (res.ok) {
              response = res;
              usedModel = dynObj.url.match(/models\/([^:]+)/)?.[1] || usedModel;
              break;
            }
          }
        }
      } catch (e) {}
    }

    if (!response || !response.ok) {
      return {
        statusCode: 502,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          success: false,
          error: 'GEMINI_API_ERROR',
          message: lastErrMsg || 'Failed to reach any supported Gemini model.'
        })
      };
    }

    const geminiData = await response.json();
    const candidate = geminiData.candidates && geminiData.candidates[0];
    const outputText = candidate && candidate.content && candidate.content.parts && candidate.content.parts[0] && candidate.content.parts[0].text;

    if (!outputText) {
      return {
        statusCode: 500,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          success: false,
          error: 'NO_RESPONSE',
          message: 'Gemini completed without returning extracted text.'
        })
      };
    }

    let parsedResume;
    try {
      parsedResume = JSON.parse(outputText);
    } catch (parseErr) {
      try {
        const cleanedJson = outputText.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
        parsedResume = JSON.parse(cleanedJson);
      } catch (e2) {
        return {
          statusCode: 500,
          headers: CORS_HEADERS,
          body: JSON.stringify({
            success: false,
            error: 'JSON_PARSE_ERROR',
            message: 'Failed to parse Gemini output as structured JSON.',
            raw: outputText
          })
        };
      }
    }

    // Return successfully extracted structured resume
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        success: true,
        model: usedModel,
        data: parsedResume
      })
    };

  } catch (error) {
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        success: false,
        error: 'INTERNAL_ERROR',
        message: error.message || 'Internal server error processing resume.'
      })
    };
  }
};
