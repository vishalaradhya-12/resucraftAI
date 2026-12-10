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
0. STRICT ZERO-TRIMMING & VERBATIM COMPLETENESS: Extract 100% of the resume across ALL pages. NEVER summarize, condense, shorten, paraphrase, or omit ANY bullet point, job role, project, skill, certification, course, achievement, or education entry. Copy every bullet statement verbatim, preserve all full date ranges (e.g. "2018 - 2022", not just "2022"), preserve every listed skill individually, and include every section present in the input.
1. Fix OCR, kerning, and line-wrapping errors (e.g. "Mar 202 3" -> "Mar 2023", "Pharmacolog y" -> "Pharmacology", "completenes s" -> "completeness", "G A G A N A" -> "GAGANA").
2. STRICT GROUNDING: Extract ONLY facts, job titles, employers, metrics, skills, projects, certifications, and education explicitly present in the resume. NEVER invent or infer missing employers, degrees, skills, or numbers.
3. Experience: Extract every job with exact job title, company name, location, and dates (e.g. "Nov 2023 - Present").
4. Bullets: Each bullet must be an individual, complete, clean accomplishment statement. Do NOT combine multiple bullets into one. Do NOT split a single sentence across bullets. Never include repeated job titles inside bullet text.
5. Skills: Group explicitly stated skills into clean Title Case category labels such as "Technical Skills", "Tools & Platforms", "Domain Expertise", "Soft Skills", "Languages", or the exact capitalized category names from the resume (NEVER use raw lowercase JSON keys like "technical", "tools", or "soft"; do NOT invent tech terms for non-tech resumes).
6. Projects: Extract notable personal, academic, or key projects with exact project name, date/role, URL, tech stack, and accomplishment bullets.
7. Education: Extract degrees/certifications/schooling (including Engineering, PUC/12th, High School/10th, CGPA/percentage), institutions, locations, and graduation years. Only populate "location" if it is NOT already included inside "institution" (never duplicate the city/state).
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
    "Technical Skills": ["Skill 1", "Skill 2"],
    "Domain Expertise": ["Domain 1", "Domain 2"],
    "Tools & Platforms": ["Tool 1", "Tool 2"],
    "Soft Skills": ["Soft Skill 1"]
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

const TAILOR_SYSTEM_INSTRUCTION = `You are a Principal Technical Resume Writer. Rewrite ONLY the provided resume bullet(s) so the specified target JD skills or tools weave naturally and credibly into the candidate's ACTUAL domain and role.

Strict rules:
1. STRICT GROUNDING: Preserve every real employer domain detail, tool context, and EVERY original number, percentage, or currency metric verbatim (e.g. keep 12%, 25K+, Rs/INR/USD exact — NEVER invent metrics or fabricate companies). NEVER transplant the target JD's team, department, or job title (such as "for Product Controllers" or "Analytics Solutions Associate") or unrelated degree majors ("Computer Science") into a past employer bullet.
2. EXECUTIVE GRAMMAR: Write ONE crisp, cohesive Google XYZ accomplishment sentence (~18-32 words). NEVER glue repetitive comma-tails (like "while sustaining 12% operational impact"), NEVER duplicate words (like "workflows workflows"), and NEVER output leading bullet glyphs.
3. Return ONLY raw JSON: { "tailoredBullets": [ { "expIdx": 0, "bIdx": 0, "text": "..." } ] }`;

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

    const isTailorMode = payload.mode === 'tailor' && Array.isArray(payload.bullets) && payload.bullets.length > 0;
    const { text, images } = payload;
    if (!isTailorMode && !text && (!images || images.length === 0)) {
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

    // Build Gemini multimodal parts (extraction mode or semantic bullet tailoring mode)
    const parts = isTailorMode
      ? [
          { text: TAILOR_SYSTEM_INSTRUCTION },
          {
            text: JSON.stringify({
              targetKeywords: Array.isArray(payload.keywords) ? payload.keywords.slice(0, 6) : [],
              jobDescriptionContext: String(payload.jdText || '').slice(0, 1400),
              bullets: payload.bullets.slice(0, 4)
            })
          }
        ]
      : [
          { text: SYSTEM_INSTRUCTION }
        ];

    if (!isTailorMode && text) {
      parts.push({ text: `RAW RESUME CONTENT TO EXTRACT:\n\n${text}` });
    }

    if (!isTailorMode && Array.isArray(images) && images.length > 0) {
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

    // Fast Flash models first (Gemini 3.5 / 3 use thinkingLevel; Gemini 2.5 uses thinkingBudget: 0)
    const candidateEndpoints = [
      { url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', thinkingMode: 'minimal' },
      { url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent', thinkingMode: 'minimal' },
      { url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash:generateContent', thinkingMode: 'minimal' },
      { url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', thinkingMode: 'budget0' },
      { url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent', thinkingMode: 'budget0' }
    ];

    let response = null;
    let lastErrMsg = '';
    let usedModel = 'gemini-3.5-flash-lite';

    const postToGemini = async (url, thinkingMode) => {
      const geminiUrl = `${url}?key=${encodeURIComponent(apiKey.trim())}`;
      const genConfig = {
        temperature: 0.1,
        maxOutputTokens: 16384,
        responseMimeType: 'application/json'
      };
      if (thinkingMode === 'minimal') {
        genConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' };
      } else if (thinkingMode === 'budget0') {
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
        fetchOpts.signal = AbortSignal.timeout(8500);
      }
      return fetch(geminiUrl, fetchOpts);
    };

    const tryEndpoint = async (endpointObj) => {
      const mode = endpointObj.thinkingMode || 'none';
      let res = await postToGemini(endpointObj.url, mode);
      if (res.ok) return { ok: true, res };
      let errText = await res.text();
      if (res.status === 400 && mode !== 'none' && /thinking/i.test(errText)) {
        res = await postToGemini(endpointObj.url, 'none');
        if (res.ok) return { ok: true, res };
        errText = await res.text();
      }
      let errMsg = `HTTP ${res.status}`;
      try {
        const parsedErr = JSON.parse(errText);
        if (parsedErr.error && parsedErr.error.message) {
          errMsg = parsedErr.error.message;
        }
      } catch (e) {}
      return { ok: false, status: res.status, errMsg };
    };

    for (const endpointObj of candidateEndpoints) {
      try {
        const result = await tryEndpoint(endpointObj);
        if (result.ok) {
          response = result.res;
          const match = endpointObj.url.match(/models\/([^:]+)/);
          if (match) usedModel = match[1];
          break;
        }

        lastErrMsg = result.errMsg;

        // If invalid key / unauthorized / rate limit, return immediately without retrying remaining models
        if (result.status === 401 || result.status === 403 || result.status === 429) {
          return {
            statusCode: result.status,
            headers: CORS_HEADERS,
            body: JSON.stringify({
              success: false,
              error: 'GEMINI_API_ERROR',
              message: result.errMsg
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
          const scoreModel = (m) => {
            const name = (m.name || '').toLowerCase();
            const verMatch = name.match(/gemini-(\d+(?:\.\d+)?)/);
            const ver = verMatch ? parseFloat(verMatch[1]) : 1.0;
            return ver * 100 + (name.includes('flash') ? 50 : 0) + (name.includes('lite') ? 5 : 0) - (/(exp|preview)/.test(name) ? 10 : 0);
          };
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
            .sort((a, b) => scoreModel(b) - scoreModel(a))
            .slice(0, 4)
            .map(m => {
              const name = (m.name || '').toLowerCase();
              const thinkingMode = /gemini-3/.test(name) ? 'minimal' : (name.includes('2.5') ? 'budget0' : 'none');
              return { url: `https://generativelanguage.googleapis.com/v1beta/${m.name}:generateContent`, thinkingMode };
            });
          for (const dynObj of dynModels) {
            const result = await tryEndpoint(dynObj);
            if (result.ok) {
              response = result.res;
              usedModel = dynObj.url.match(/models\/([^:]+)/)?.[1] || usedModel;
              break;
            }
            if (result.errMsg) lastErrMsg = result.errMsg;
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

    if (candidate && candidate.finishReason === 'MAX_TOKENS') {
      return {
        statusCode: 502,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          success: false,
          error: 'MAX_TOKENS',
          message: 'AI output reached token limit before finishing resume JSON.'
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
