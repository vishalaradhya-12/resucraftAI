/**
 * ResuCraft Main Application Controller
 * Handles state management, UI synchronization, ATS score animations, and exports
 */

class ResuCraftApp {
  constructor() {
    this.currentProfileId = 'vishal_aradhya';
    this.hasUserLoadedResume = false;
    this.resumeData = JSON.parse(JSON.stringify(SAMPLE_PROFILES.vishal_aradhya));
    this.jdText = "";
    this.atsResult = null;
    this.activeTab = 'jd-analyzer';
    this.zoomLevel = 100;
    this.lastReplacedBullet = null;
    try { this.aiConsent = localStorage.getItem('resucraft_ai_consent') === 'true'; } catch (e) { this.aiConsent = false; }
    if (window.resumeParser && typeof window.resumeParser.migrateLegacyGeminiKey === 'function') window.resumeParser.migrateLegacyGeminiKey();

    // Always start with a clean empty scanner on page launch (no old JD pre-filled).
    // Clear legacy 'resucraft_session' so stale JDs from earlier sessions never reappear on startup.
    try {
      localStorage.removeItem('resucraft_session');
    } catch (e) { }

    this.init();
  }

  saveSession() {
    // Keep current work in-memory during active session; do not persist stale JDs across fresh launches.
  }

  isAiEnabled() {
    return this.aiConsent === true;
  }

  setAiEnabled(enabled) {
    this.aiConsent = enabled === true;
    try { localStorage.setItem('resucraft_ai_consent', this.aiConsent ? 'true' : 'false'); } catch (e) { }
    const toggle = document.getElementById('ai-consent-toggle');
    if (toggle) toggle.checked = this.aiConsent;
    const engineAi = document.getElementById('engine-card-ai');
    const engineLocal = document.getElementById('engine-card-local');
    if (engineAi && engineLocal) {
      engineAi.classList.toggle('active', this.aiConsent);
      engineLocal.classList.toggle('active', !this.aiConsent);
    }
    if (!this.aiConsent) {
      clearTimeout(this._jdAiTimer);
      this._jdAiCache = {};
      try { localStorage.removeItem('resucraft_jd_ai_cache'); } catch (e) { }
    }
  }

  init() {
    this.bindEvents();
    this.initChatCorrections();
    this.initAccessibility();
    this.bindTools();
    this.setAiEnabled(this.aiConsent);

    // Restore UI fields from session (if auto-restored)
    const jdField = document.getElementById('jd-input-text');
    if (jdField && this.jdText) jdField.value = this.jdText;
    const profileSelect = document.getElementById('sample-profile-select');
    if (profileSelect && this.currentProfileId) {
      if (this.currentProfileId === 'custom' && this.resumeData) {
        let customOpt = profileSelect.querySelector('option[value="custom"]');
        if (!customOpt) {
          customOpt = document.createElement('option');
          customOpt.value = 'custom';
          profileSelect.insertBefore(customOpt, profileSelect.firstChild);
        }
        customOpt.disabled = false;
        customOpt.hidden = false;
        customOpt.innerText = `${this.resumeData.name || 'My Resume'} (Imported)`;
      }
      profileSelect.value = this.currentProfileId;
    }
    this.populateEditor();
    this.runATSAnalysis();
    this.renderResumePreview();
    this.updateProfileStatusUI();
    this.updateGuidedStepper();
    this.initWelcomeOnboarding();
  }

  bindEvents() {
    ['btn-ai-summary', 'btn-add-experience', 'btn-add-project', 'btn-add-education', 'btn-add-cert'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', (e) => e.stopPropagation());
    });
    // Navigation Tabs (Left Sidebar)
    document.querySelectorAll('.nav-tab').forEach(tab => {
      tab.addEventListener('click', (e) => {
        const targetTab = e.currentTarget.getAttribute('data-tab');
        this.switchTab(targetTab);
      });
    });

    // 3-Step Guided Stepper Click Handlers
    const step1 = document.getElementById('step-nav-resume');
    if (step1) {
      step1.addEventListener('click', () => {
        this.switchTab('content-editor');
      });
    }
    const step2 = document.getElementById('step-nav-jd');
    if (step2) {
      step2.addEventListener('click', () => {
        this.switchTab('jd-analyzer');
        const jdField = document.getElementById('jd-input-text');
        if (jdField) jdField.focus();
      });
    }
    const step3 = document.getElementById('step-nav-tailor');
    if (step3) {
      step3.addEventListener('click', () => {
        this.switchTab('jd-analyzer');
        const banner = document.getElementById('auto-tailor-banner');
        if (banner) banner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }

    // Sample Profile Switcher
    const profileSelect = document.getElementById('sample-profile-select');
    if (profileSelect) {
      profileSelect.addEventListener('change', (e) => {
        this.loadSampleProfile(e.target.value);
      });
    }

    // Sync helper for both Scanner JD and Results JD textareas
    const syncJdValue = (val, sourceId = null) => {
      this.jdText = val;
      const rJd = document.getElementById('jd-input-text');
      const sJd = document.getElementById('scanner-jd-input');
      if (rJd && sourceId !== 'jd-input-text') rJd.value = val;
      if (sJd && sourceId !== 'scanner-jd-input') sJd.value = val;
    };

    // Results JD Textarea Input
    const jdInput = document.getElementById('jd-input-text');
    if (jdInput) {
      jdInput.value = this.jdText;
      jdInput.addEventListener('input', () => {
        syncJdValue(jdInput.value, 'jd-input-text');
        this.runATSAnalysis();
        this.renderResumePreview();
      });
    }

    // Scanner JD Textarea Input
    const scannerJdInput = document.getElementById('scanner-jd-input');
    if (scannerJdInput) {
      scannerJdInput.value = this.jdText;
      scannerJdInput.addEventListener('input', () => {
        syncJdValue(scannerJdInput.value, 'scanner-jd-input');
        this.scheduleJDAnalysis();
      });
    }

    // Load matching JD buttons (Results + Scanner)
    const handleLoadSampleJd = () => {
      const profile = SAMPLE_PROFILES[this.currentProfileId] || SAMPLE_PROFILES['vishal_aradhya'];
      if (profile && profile.matchingJD) {
        syncJdValue(profile.matchingJD.text);
        this.showToast(`Loaded sample job posting: ${profile.matchingJD.title}`, 'success');
        this.runATSAnalysis();
        this.renderResumePreview();
      }
    };
    const loadJdBtn = document.getElementById('btn-load-matched-jd');
    if (loadJdBtn) loadJdBtn.addEventListener('click', handleLoadSampleJd);
    const scannerLoadJdBtn = document.getElementById('btn-scanner-load-jd');
    if (scannerLoadJdBtn) scannerLoadJdBtn.addEventListener('click', handleLoadSampleJd);

    // Clear JD buttons (Results + Scanner)
    const handleClearJd = () => {
      syncJdValue('');
      this.showToast('Job description cleared', 'info');
      this.runATSAnalysis();
      this.renderResumePreview();
    };
    const clearJdBtn = document.getElementById('btn-clear-jd');
    if (clearJdBtn) clearJdBtn.addEventListener('click', handleClearJd);
    const scannerClearJdBtn = document.getElementById('btn-scanner-clear-jd');
    if (scannerClearJdBtn) scannerClearJdBtn.addEventListener('click', handleClearJd);

    // Template Switcher Buttons with Gallery Sync
    const applyTemplate = (tplName) => {
      document.querySelectorAll('.tpl-btn').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-tpl') === tplName);
      });
      document.querySelectorAll('.gallery-card').forEach(c => {
        c.classList.toggle('active', c.getAttribute('data-tpl') === tplName);
      });
      if (this.inlineEditing) this.syncInlineEdits();
      window.resumeTemplates.setTemplate(tplName);
      this.renderResumePreview();
      this.resetCanvasScroll();
    };

    document.querySelectorAll('.tpl-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const tplName = e.currentTarget.getAttribute('data-tpl');
        applyTemplate(tplName);
      });
    });

    // Layout Gallery Modal Controls
    const galleryModal = document.getElementById('modal-template-gallery');
    const openGalleryBtn = document.getElementById('btn-open-template-gallery');
    const closeGalleryBtn = document.getElementById('btn-close-gallery-modal');
    const closeGalleryFooter = document.getElementById('btn-close-gallery-footer');

    if (openGalleryBtn && galleryModal) {
      openGalleryBtn.addEventListener('click', () => {
        // Sync active state in modal
        const currentTpl = window.resumeTemplates.currentTemplate || 'classic-ats';
        document.querySelectorAll('.gallery-card').forEach(c => {
          c.classList.toggle('active', c.getAttribute('data-tpl') === currentTpl);
        });
        galleryModal.style.display = 'flex';
      });
    }

    const closeGallery = () => {
      if (galleryModal) galleryModal.style.display = 'none';
    };
    if (closeGalleryBtn) closeGalleryBtn.addEventListener('click', closeGallery);
    if (closeGalleryFooter) closeGalleryFooter.addEventListener('click', closeGallery);
    if (galleryModal) {
      galleryModal.addEventListener('click', (e) => {
        if (e.target === galleryModal) closeGallery();
      });
    }

    document.querySelectorAll('.gallery-card').forEach(card => {
      card.addEventListener('click', (e) => {
        const tplName = e.currentTarget.getAttribute('data-tpl');
        applyTemplate(tplName);
        closeGallery();
        const friendlyNames = {
          'classic-ats': 'Classic ATS (Single-Column)',
          'tech': 'Tech Modern (Skills-First)',
          'executive': 'Executive Leadership',
          'minimal': 'Harvard Minimal',
          'nordic': 'Nordic Clean (2-Column)'
        };
        this.showToast(`Applied ${friendlyNames[tplName] || tplName} layout`, 'success');
      });
    });

    // Color Swatches — Default to Executive Black
    const initialTheme = window.resumeTemplates.colorTheme || 'black';
    document.querySelectorAll('.color-swatch').forEach(s => {
      s.classList.toggle('active', s.getAttribute('data-theme') === initialTheme);
    });

    document.querySelectorAll('.color-swatch').forEach(swatch => {
      swatch.addEventListener('click', (e) => {
        document.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('active'));
        const target = e.currentTarget;
        target.classList.add('active');
        const theme = target.getAttribute('data-theme');
        if (this.inlineEditing) this.syncInlineEdits();
        window.resumeTemplates.setColorTheme(theme);
        this.renderResumePreview();
      });
    });

    // Keyword Highlight Toggle
    const highlightToggle = document.getElementById('toggle-kw-highlight');
    if (highlightToggle) {
      highlightToggle.addEventListener('change', (e) => {
        if (this.inlineEditing) this.syncInlineEdits();
        window.resumeTemplates.toggleHighlight(e.target.checked);
        this.renderResumePreview();
      });
    }

    // Font Family Typography Selector
    const fontFamilySelect = document.getElementById('font-family-select');
    if (fontFamilySelect && window.resumeTemplates) {
      if (window.resumeTemplates.fontFamily) {
        fontFamilySelect.value = window.resumeTemplates.fontFamily;
      }
      fontFamilySelect.addEventListener('change', (e) => {
        if (this.inlineEditing) this.syncInlineEdits();
        window.resumeTemplates.setFontFamily(e.target.value);
        this.renderResumePreview();
      });
    }

    // Font Size Selector
    const fontSizeSelect = document.getElementById('font-size-select');
    if (fontSizeSelect) {
      fontSizeSelect.addEventListener('change', (e) => {
        if (this.inlineEditing) this.syncInlineEdits();
        window.resumeTemplates.setFontSize(e.target.value);
        this.renderResumePreview();
      });
    }

    // Zoom Controls
    const zoomInBtn = document.getElementById('btn-zoom-in');
    if (zoomInBtn) {
      zoomInBtn.addEventListener('click', () => this.setZoom(this.zoomLevel + 10));
    }
    const zoomOutBtn = document.getElementById('btn-zoom-out');
    if (zoomOutBtn) {
      zoomOutBtn.addEventListener('click', () => this.setZoom(this.zoomLevel - 10));
    }
    const zoomFitBtn = document.getElementById('btn-zoom-fit');
    if (zoomFitBtn) {
      zoomFitBtn.addEventListener('click', () => this.setZoom(100));
    }

    // Accordion Headers in Content Editor
    document.querySelectorAll('.accordion-header').forEach(header => {
      header.addEventListener('click', (e) => {
        const sec = e.currentTarget.closest('.accordion-section');
        if (sec) sec.classList.toggle('collapsed');
      });
    });

    // Toggle All Accordions
    const toggleAllAccBtn = document.getElementById('btn-toggle-all-accordions');
    if (toggleAllAccBtn) {
      toggleAllAccBtn.addEventListener('click', () => {
        const sections = document.querySelectorAll('.accordion-section');
        const anyOpen = Array.from(sections).some(s => !s.classList.contains('collapsed'));
        sections.forEach(s => s.classList.toggle('collapsed', anyOpen));
        toggleAllAccBtn.innerText = anyOpen ? '▸ Expand All' : '▾ Collapse All';
      });
    }

    // Print / Download PDF Button
    const printBtn = document.getElementById('btn-print-pdf');
    if (printBtn) {
      printBtn.addEventListener('click', () => {
        this.printResume();
      });
    }

    // Copy ATS Plaintext Button
    const copyAtsBtn = document.getElementById('btn-copy-ats');
    if (copyAtsBtn) {
      copyAtsBtn.addEventListener('click', () => {
        this.copyAtsPlaintext();
      });
    }

    // Export JSON Button
    const exportJsonBtn = document.getElementById('btn-export-json');
    if (exportJsonBtn) {
      exportJsonBtn.addEventListener('click', () => {
        this.exportJson();
      });
    }

    // Import JSON File Input
    const importInput = document.getElementById('import-json-file');
    if (importInput) {
      importInput.addEventListener('change', (e) => {
        this.importJson(e);
      });
    }

    // AI Generate Summary Button
    const genSummaryBtn = document.getElementById('btn-ai-summary');
    if (genSummaryBtn) {
      genSummaryBtn.addEventListener('click', () => {
        this.generateSmartSummary();
      });
    }

    // Restore Original Resume Buttons
    const headerRestoreBtn = document.getElementById('btn-header-restore');
    if (headerRestoreBtn) {
      headerRestoreBtn.addEventListener('click', () => {
        this.restoreOriginalResume();
      });
    }

    const restoreResumeBtn = document.getElementById('btn-restore-resume');
    if (restoreResumeBtn) {
      restoreResumeBtn.addEventListener('click', () => {
        this.restoreOriginalResume();
      });
    }

    // 1-Click Auto-Tailor All Action
    const autoTailorAllBtn = document.getElementById('btn-auto-tailor-all');
    if (autoTailorAllBtn) {
      autoTailorAllBtn.addEventListener('click', () => {
        this.autoTailorAll();
      });
    }

    // Add All Missing Skills Buttons
    const addAllSkillsBtn = document.getElementById('btn-auto-add-skills');
    if (addAllSkillsBtn) {
      addAllSkillsBtn.addEventListener('click', () => {
        this.addAllMissingSkills();
      });
    }
    const missingAddAllSkillsBtn = document.getElementById('btn-missing-add-all-skills');
    if (missingAddAllSkillsBtn) {
      missingAddAllSkillsBtn.addEventListener('click', () => {
        this.addAllMissingSkills();
      });
    }

    // Weave All Missing Bullets Buttons
    const weaveAllBulletsBtn = document.getElementById('btn-auto-weave-bullets');
    if (weaveAllBulletsBtn) {
      weaveAllBulletsBtn.addEventListener('click', () => {
        this.weaveAllMissingBullets();
      });
    }
    const missingWeaveAllBtn = document.getElementById('btn-missing-weave-all');
    if (missingWeaveAllBtn) {
      missingWeaveAllBtn.addEventListener('click', () => {
        this.weaveAllMissingBullets();
      });
    }

    // Bullet Tailorer trigger button
    const generateBulletsBtn = document.getElementById('btn-generate-bullets');
    if (generateBulletsBtn) {
      generateBulletsBtn.addEventListener('click', () => {
        this.runBulletTailorer();
      });
    }

    // Mobile View Segmented Switcher & Navigation
    const mainContainer = document.getElementById('main-studio-container');
    const segEditor = document.getElementById('btn-seg-editor');
    const segPreview = document.getElementById('btn-seg-preview');

    const setMobileView = (view) => {
      if (!mainContainer) return;
      if (view === 'editor') {
        mainContainer.classList.remove('mobile-mode-preview');
        mainContainer.classList.add('mobile-mode-editor');
        if (segEditor) segEditor.classList.add('active');
        if (segPreview) segPreview.classList.remove('active');
        window.scrollTo(0, 0);
      } else {
        mainContainer.classList.remove('mobile-mode-editor');
        mainContainer.classList.add('mobile-mode-preview');
        if (segEditor) segEditor.classList.remove('active');
        if (segPreview) segPreview.classList.add('active');
        requestAnimationFrame(() => {
          this.updateMobileCanvasScale();
          this.resetCanvasScroll();
        });
        window.scrollTo(0, 0);
      }
    };

    if (segEditor) segEditor.addEventListener('click', () => setMobileView('editor'));
    if (segPreview) segPreview.addEventListener('click', () => setMobileView('preview'));

    const jumpBtn = document.getElementById('btn-mobile-jump-preview');
    if (jumpBtn) jumpBtn.addEventListener('click', () => setMobileView('preview'));

    const backBtn = document.getElementById('btn-mobile-back-editor');
    if (backBtn) backBtn.addEventListener('click', () => setMobileView('editor'));

    const mobilePdfBtn = document.getElementById('btn-mobile-download-pdf');
    if (mobilePdfBtn) mobilePdfBtn.addEventListener('click', () => this.printResume());

    window.addEventListener('resize', () => {
      this.updateMobileCanvasScale();
    });

    // Header More Options Utilities Dropdown
    const moreBtn = document.getElementById('btn-header-more');
    const moreDropdown = document.getElementById('header-utils-dropdown');
    if (moreBtn && moreDropdown) {
      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        moreDropdown.style.display = moreDropdown.style.display === 'none' ? 'block' : 'none';
      });
      document.addEventListener('click', (e) => {
        if (!moreDropdown.contains(e.target) && e.target !== moreBtn) {
          moreDropdown.style.display = 'none';
        }
      });
    }

    this.initShellMenus();

    // Active Resume Card in Left Panel
    const cardChangeBtn = document.getElementById('btn-card-change-resume');
    if (cardChangeBtn) {
      cardChangeBtn.addEventListener('click', () => {
        if (typeof this.openResumeImporter === 'function') this.openResumeImporter();
      });
    }
    const cardAiBtn = document.getElementById('btn-card-ai-rescan');
    if (cardAiBtn) {
      cardAiBtn.addEventListener('click', () => {
        if (typeof this.openResumeImporter === 'function') this.openResumeImporter();
        const aiDeepBtn = document.getElementById('btn-ai-deep-parse');
        if (aiDeepBtn) aiDeepBtn.click();
      });
    }

    const aiConsentToggle = document.getElementById('ai-consent-toggle');
    if (aiConsentToggle) {
      aiConsentToggle.checked = this.isAiEnabled();
      aiConsentToggle.addEventListener('change', () => {
        this.setAiEnabled(aiConsentToggle.checked);
        this.showToast(this.isAiEnabled()
          ? 'Gemini AI enabled. Resume/JD content may be sent to Google for AI actions.'
          : 'Gemini AI disabled. Local-only mode is active.', 'info');
      });
    }

    // Modal Engine Selector Radio Cards
    const engineAi = document.getElementById('engine-card-ai');
    const engineLocal = document.getElementById('engine-card-local');
    if (engineAi && engineLocal) {
      engineAi.addEventListener('click', () => this.setAiEnabled(true));
      engineLocal.addEventListener('click', () => this.setAiEnabled(false));
    }

    // ================= OPTION A: 2-BOX SCANNER CONTROLLER =================
    const viewScanner = document.getElementById('view-scanner');
    const viewResults = document.getElementById('view-results');
    const btnMatchTailor = document.getElementById('btn-match-and-tailor');
    const btnBackScanner = document.getElementById('btn-back-to-scanner');
    const btnHeaderDemo = document.getElementById('btn-header-demo-top');
    const dropzoneBox = document.getElementById('scanner-dropzone');
    const pasteBox = document.getElementById('scanner-paste-box');
    const loadedBox = document.getElementById('scanner-resume-loaded');
    const togglePasteBtn = document.getElementById('btn-toggle-paste-view');
    const backDropzoneBtn = document.getElementById('btn-back-to-dropzone');
    const replaceResumeBtn = document.getElementById('btn-scanner-replace-resume');
    const rescanAiBtn = document.getElementById('btn-scanner-ai-deep-read');
    const resultsScoreBadge = document.getElementById('results-score-badge');
    const copyAtsResultsBtn = document.getElementById('btn-copy-ats-results');
    const printPdfResultsBtn = document.getElementById('btn-print-pdf-results');

    // Toggle Paste vs Dropzone in Box 1
    if (togglePasteBtn && dropzoneBox && pasteBox) {
      togglePasteBtn.addEventListener('click', () => {
        dropzoneBox.style.display = 'none';
        pasteBox.style.display = 'flex';
      });
    }
    if (backDropzoneBtn && dropzoneBox && pasteBox) {
      backDropzoneBtn.addEventListener('click', () => {
        pasteBox.style.display = 'none';
        dropzoneBox.style.display = 'flex';
      });
    }

    // Scanner Box 1 File Upload & Drag-and-Drop
    const scannerFileInput = document.getElementById('scanner-resume-file-input');
    const scannerBrowseBtn = document.getElementById('btn-scanner-browse-file');
    const scannerDropStatus = document.getElementById('scanner-dropzone-file-status');
    const scannerPasteTextarea = document.getElementById('scanner-paste-textarea');
    const scannerParsePasteBtn = document.getElementById('btn-parse-pasted-resume');

    const applyParsedToScanner = (parsed, sourceLabel = 'Parsed Document') => {
      if (!parsed) return;
      this.resumeData = parsed;
      this.currentProfileId = 'custom';
      this.isCustomResume = true;
      this.hasUserLoadedResume = true;
      this.originalResumeSnapshot = JSON.parse(JSON.stringify(parsed));

      const srlName = document.getElementById('srl-candidate-name');
      const srlMeta = document.getElementById('srl-candidate-meta');
      const srlRoles = document.getElementById('srl-pill-roles');
      const srlSkills = document.getElementById('srl-pill-skills');
      const srlBadge = document.getElementById('srl-pill-ai-badge');

      const expCount = (parsed.experience || []).length;
      const skillCount = !parsed.skills ? 0 : Array.isArray(parsed.skills)
        ? parsed.skills.length
        : Object.values(parsed.skills).reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0);

      if (srlName) srlName.innerText = parsed.name || 'Resume Loaded';
      if (srlMeta) srlMeta.innerText = parsed.targetTitle || sourceLabel;
      if (srlRoles) srlRoles.innerText = `${expCount} Role${expCount === 1 ? '' : 's'}`;
      if (srlSkills) srlSkills.innerText = `${skillCount} Skills`;
      if (srlBadge) srlBadge.innerText = sourceLabel;

      if (dropzoneBox) dropzoneBox.style.display = 'none';
      if (pasteBox) pasteBox.style.display = 'none';
      if (loadedBox) loadedBox.style.display = 'flex';

      this.populateEditor();
      this.updateProfileStatusUI();
      this.runATSAnalysis();
      this.renderResumePreview();
    };

    const handleScannerFile = async (file) => {
      if (!file) return;
      const seq = (this._scannerParseSeq = (this._scannerParseSeq || 0) + 1);
      this._userEditedResume = false;
      this._lastUploadedFile = file;
      const isImageResume = window.resumeParser.detectResumeFormat(file) === 'image';
      const setStatus = (msg) => {
        if (!scannerDropStatus) return;
        scannerDropStatus.style.display = msg ? 'block' : 'none';
        scannerDropStatus.innerText = msg || '';
      };
      this._resumeParsing = true;
      setStatus(`Reading ${file.name}...`);
      try {
        let finalParsed = null;
        let sourceLabel = this.isAiEnabled() ? 'GenAI Layout Parser' : 'Parsed Locally';
        if (this.isAiEnabled()) {
          setStatus(`GenAI is reading ${file.name}: format, layout, sections and every bullet...`);
          try {
            const result = await window.resumeParser.parseFileWithGenAI(file);
            if (seq !== this._scannerParseSeq) return;
            finalParsed = result.parsed;
            this._lastExtractedRawText = result.bundle.text || '';
            sourceLabel = `GenAI ${result.bundle.format.toUpperCase()} · Quality ${result.quality.score}/100${result.repaired ? ' · Repaired' : ''}`;
          } catch (aiErr) {
            const bundle = await window.resumeParser.extractDocument(file).catch(() => null);
            const localParsed = bundle ? window.resumeParser.parseBundleLocally(bundle) : null;
            if (!localParsed) throw aiErr;
            finalParsed = localParsed;
            this._lastExtractedRawText = bundle.text || '';
            sourceLabel = 'Parsed Locally (GenAI unavailable)';
            this.showToast('GenAI reader is unavailable right now, so the local parser was used. Please review your sections.', 'info');
          }
        } else {
          const bundle = await window.resumeParser.extractDocument(file);
          this._lastExtractedRawText = bundle.text || '';
          finalParsed = window.resumeParser.parseBundleLocally(bundle);
          if (!finalParsed) throw new Error('This file needs GenAI visual/layout parsing. Enable Gemini AI processing explicitly, or upload a text-based PDF/DOCX/ODT/RTF for local parsing.');
        }
        const aiHasBody = finalParsed && ((finalParsed.experience?.length || 0) + (finalParsed.education?.length || 0) + (finalParsed.projects?.length || 0)) > 0;
        if (!aiHasBody) throw new Error('The parser could not find resume sections in this file. Try a clearer PDF/image or paste the resume text.');
        applyParsedToScanner(finalParsed, sourceLabel);
        setStatus('');
        this.showToast(`Loaded ${finalParsed.name || file.name}. Paste the job description and click "Evaluate & Tailor Resume".`, 'success');
      } catch (err) {
        setStatus(err.message || 'Could not read file.');
        this.showToast(err.message || 'Failed to parse file', 'error');
      } finally {
        if (seq === this._scannerParseSeq) this._resumeParsing = false;
      }
    };

    if (scannerBrowseBtn && scannerFileInput) {
      scannerBrowseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        scannerFileInput.click();
      });
    }
    if (dropzoneBox && scannerFileInput) {
      dropzoneBox.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        scannerFileInput.click();
      });
      dropzoneBox.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzoneBox.classList.add('dragover');
      });
      dropzoneBox.addEventListener('dragleave', () => dropzoneBox.classList.remove('dragover'));
      dropzoneBox.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzoneBox.classList.remove('dragover');
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
          handleScannerFile(e.dataTransfer.files[0]);
        }
      });
      scannerFileInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files[0]) handleScannerFile(e.target.files[0]);
      });
    }

    if (scannerParsePasteBtn && scannerPasteTextarea) {
      scannerParsePasteBtn.addEventListener('click', async () => {
        const txt = scannerPasteTextarea.value.trim();
        if (txt.length < 20) {
          this.showToast('Please paste your resume text first (minimum 20 characters).', 'error');
          return;
        }
        const seq = (this._scannerParseSeq = (this._scannerParseSeq || 0) + 1);
        this._userEditedResume = false;
        this._lastUploadedFile = null;
        this._lastExtractedRawText = txt;
        this._resumeParsing = true;
        const origLabel = scannerParsePasteBtn.innerHTML;
        scannerParsePasteBtn.disabled = true;
        scannerParsePasteBtn.innerHTML = this.isAiEnabled() ? 'AI is reading your resume...' : 'Reading your resume locally...';
        const localParsed = window.resumeParser.parseText(txt);
        let finalParsed = localParsed;
        let label = this.isAiEnabled() ? 'Gemini AI' : 'Parsed Locally';
        try {
          if (this.isAiEnabled()) {
            const aiParsed = await window.resumeParser.parseWithGemini(txt, {});
            if (seq !== this._scannerParseSeq) return;
            finalParsed = window.resumeParser.sanitizeParsedResume(window.resumeParser.reconcileWithFallback(aiParsed, localParsed), txt);
          }
        } catch (e) {
          label = 'Parsed Locally (AI unavailable)';
          this.showToast('AI reader is unavailable right now, so the local parser was used. Please review your sections.', 'info');
        } finally {
          scannerParsePasteBtn.disabled = false;
          scannerParsePasteBtn.innerHTML = origLabel;
          if (seq === this._scannerParseSeq) this._resumeParsing = false;
        }
        if (seq !== this._scannerParseSeq) return;
        applyParsedToScanner(finalParsed, label);
        this.showToast(`Loaded ${finalParsed.name || 'your resume'}.`, 'success');
      });
    }

    // Replace Resume in Box 1
    if (replaceResumeBtn && dropzoneBox && loadedBox) {
      replaceResumeBtn.addEventListener('click', () => {
        this._scannerParseSeq = (this._scannerParseSeq || 0) + 1;
        loadedBox.style.display = 'none';
        dropzoneBox.style.display = 'flex';
        this.hasUserLoadedResume = false;
        if (scannerFileInput) scannerFileInput.value = '';
        if (scannerDropStatus) scannerDropStatus.innerText = '';
      });
    }

    // Re-scan with AI in Box 1
    if (rescanAiBtn) {
      rescanAiBtn.addEventListener('click', () => {
        if (typeof this.runAiDeepParse === 'function') {
          this.runAiDeepParse();
        } else {
          const aiDeepBtn = document.getElementById('btn-ai-deep-parse');
          if (aiDeepBtn) aiDeepBtn.click();
        }
      });
    }

    // Results Header Actions
    if (copyAtsResultsBtn) {
      copyAtsResultsBtn.addEventListener('click', () => this.copyAtsPlaintext());
    }
    if (printPdfResultsBtn) {
      printPdfResultsBtn.addEventListener('click', () => this.printResume());
    }

    // Back to Scanner
    const mainAppHeader = document.querySelector('.app-header');
    const brandHomeBtn = document.getElementById('btn-results-brand-home');

    const returnToScanner = () => {
      if (mainAppHeader) mainAppHeader.style.display = 'flex';
      if (viewResults) viewResults.style.display = 'none';
      if (viewScanner) viewScanner.style.display = 'flex';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    if (btnBackScanner) btnBackScanner.addEventListener('click', returnToScanner);
    if (brandHomeBtn) brandHomeBtn.addEventListener('click', returnToScanner);

    const transitionToResults = () => {
      if (mainAppHeader) mainAppHeader.style.display = 'none';
      if (viewScanner) viewScanner.style.display = 'none';
      if (viewResults) viewResults.style.display = 'block';
      window.scrollTo({ top: 0, behavior: 'smooth' });

      requestAnimationFrame(() => {
        this.renderResumePreview();
        this.updateGuidedStepper();
      });
    };

    // The Big Hero Match & Tailor Action
    if (btnMatchTailor && viewScanner && viewResults) {
      btnMatchTailor.addEventListener('click', async () => {
        if (this._resumeParsing || this._matchBtnBusy) {
          this.showToast('Still reading your resume with AI - one moment...', 'info');
          return;
        }
        // 1. If user pasted resume text in Box 1 without clicking extract, parse it with AI first
        const sPaste = document.getElementById('scanner-paste-textarea');
        if (!this.hasUserLoadedResume && sPaste && sPaste.value.trim().length > 20) {
          const txt = sPaste.value.trim();
          this._matchBtnBusy = true;
          const origBtnHtml = btnMatchTailor.innerHTML;
          btnMatchTailor.disabled = true;
          btnMatchTailor.innerHTML = this.isAiEnabled() ? 'AI is reading your resume...' : 'Reading your resume locally...';
          try {
            const localParsed = window.resumeParser.parseText(txt);
            let finalParsed = localParsed;
            let label = this.isAiEnabled() ? 'Gemini AI' : 'Parsed Locally';
            try {
              if (this.isAiEnabled()) {
                const aiParsed = await window.resumeParser.parseWithGemini(txt, {});
                finalParsed = window.resumeParser.sanitizeParsedResume(window.resumeParser.reconcileWithFallback(aiParsed, localParsed), txt);
              }
            } catch (e) {
              label = 'Parsed Locally (AI unavailable)';
            }
            applyParsedToScanner(finalParsed, label);
          } finally {
            this._matchBtnBusy = false;
            btnMatchTailor.disabled = false;
            btnMatchTailor.innerHTML = origBtnHtml;
          }
        }

        // 2. Guard: Require an uploaded/pasted resume before tailoring
        if (!this.hasUserLoadedResume) {
          this.showToast('Please upload or paste your resume first — or click "Sample Profile" to try a demo.', 'info');
          const boxResume = document.getElementById('box-resume-card');
          if (boxResume) {
            boxResume.style.borderColor = '#0284C7';
            setTimeout(() => { boxResume.style.borderColor = ''; }, 1800);
          }
          return;
        }

        // 3. Require a Job Description (never silently inject a mismatched sample JD)
        const sJd = document.getElementById('scanner-jd-input');
        const rJd = document.getElementById('jd-input-text');
        if (!sJd || sJd.value.trim().length < 15) {
          this.showToast('Please paste the job description you are applying for — or click "Try Sample Job".', 'info');
          const boxJd = document.getElementById('box-jd-card');
          if (boxJd) {
            boxJd.style.borderColor = '#0284C7';
            setTimeout(() => { boxJd.style.borderColor = ''; }, 1800);
          }
          if (sJd) sJd.focus();
          return;
        }
        this.jdText = sJd.value.trim();
        if (rJd) rJd.value = this.jdText;

        // 4. Run AI JD extraction up-front (up to 12s wait so Results opens with clean AI requirements)
        if (this.isAiEnabled() && !this.getCachedJDKeywords(this.jdText) && this.jdText.length >= 40) {
          this._matchBtnBusy = true;
          const origBtnHtml = btnMatchTailor.innerHTML;
          btnMatchTailor.disabled = true;
          btnMatchTailor.innerHTML = 'AI is analyzing job match...';
          try {
            await Promise.race([this.ensureJDAnalysis(), new Promise(r => setTimeout(r, 12000))]);
          } finally {
            this._matchBtnBusy = false;
            btnMatchTailor.disabled = false;
            btnMatchTailor.innerHTML = origBtnHtml;
          }
        }

        this.runATSAnalysis();
        transitionToResults();
      });
    }

    // Top Bar Try Demo Button
    if (btnHeaderDemo) {
      btnHeaderDemo.addEventListener('click', () => {
        this.hasUserLoadedResume = true;
        this.loadSampleProfile('vishal_aradhya');
        this.loadBenchmarkJd();
        this.runATSAnalysis();
        if (this.isAiEnabled()) this.autoTailorAll();

        if (resultsScoreBadge) {
          const score = this.atsResult && this.atsResult.overallScore ? this.atsResult.overallScore : 97;
          resultsScoreBadge.innerText = `${score}% Match Estimate`;
        }

        transitionToResults();
      });
    }

    // Privacy Modal & 1-Click Erase Local Data
    const eraseAllLocalData = () => {
      if (window.ResuCraftProduction && typeof window.ResuCraftProduction.clearLocalAccountData === 'function') {
        window.ResuCraftProduction.clearLocalAccountData();
      }
      try {
        ['resucraft_session', 'resucraft_gemini_key', 'resucraft_welcome_seen', 'resucraft_ai_consent',
          'resucraft_jd_ai_cache', 'resucraft_color_theme', 'resucraft_font_family', 'resucraft_onboarded_v1', 'resucraft_versions', 'resucraft_applications']
          .forEach(k => localStorage.removeItem(k));
        sessionStorage.removeItem('resucraft_gemini_key');
        this.aiConsent = false;
        this._jdAiCache = {};
        this.setAiEnabled(false);
      } catch (e) { }
      this.hasUserLoadedResume = false;
      this.isCustomResume = false;
      this.currentProfileId = 'vishal_aradhya';
      this.resumeData = JSON.parse(JSON.stringify(SAMPLE_PROFILES.vishal_aradhya));
      this.jdText = '';
      const sJd = document.getElementById('scanner-jd-input');
      const rJd = document.getElementById('jd-input-text');
      const sPaste = document.getElementById('scanner-paste-textarea');
      if (sJd) sJd.value = '';
      if (rJd) rJd.value = '';
      if (sPaste) sPaste.value = '';
      const sLoaded = document.getElementById('scanner-resume-loaded');
      const sDrop = document.getElementById('scanner-dropzone');
      if (sLoaded) sLoaded.style.display = 'none';
      if (sDrop) sDrop.style.display = 'flex';
      this.populateEditor();
      this.runATSAnalysis();
      this.renderResumePreview();
      this.updateProfileStatusUI();
      this.showToast('All local browser data erased. Cloud data, if any, remains until you delete your account.', 'success');
    };

    const privacyModal = document.getElementById('modal-privacy-security');
    const openPrivacyBtn = document.getElementById('btn-open-privacy-modal');
    const closePrivacyBtn = document.getElementById('btn-close-privacy-modal');
    const closePrivacyFooter = document.getElementById('btn-close-privacy-footer');
    const clearLocalBtn = document.getElementById('btn-clear-local-data');
    const modalEraseBtn = document.getElementById('btn-modal-erase-data');

    if (openPrivacyBtn && privacyModal) {
      openPrivacyBtn.addEventListener('click', () => { privacyModal.style.display = 'flex'; });
    }
    const closePrivacy = () => { if (privacyModal) privacyModal.style.display = 'none'; };
    if (closePrivacyBtn) closePrivacyBtn.addEventListener('click', closePrivacy);
    if (closePrivacyFooter) closePrivacyFooter.addEventListener('click', closePrivacy);
    if (privacyModal) {
      privacyModal.addEventListener('click', (e) => { if (e.target === privacyModal) closePrivacy(); });
    }
    if (clearLocalBtn) {
      clearLocalBtn.addEventListener('click', () => {
        eraseAllLocalData();
        const dd = document.getElementById('header-utils-dropdown');
        if (dd) dd.style.display = 'none';
      });
    }
    if (modalEraseBtn) {
      modalEraseBtn.addEventListener('click', () => {
        eraseAllLocalData();
        closePrivacy();
      });
    }

    // Bind Live Content Form Inputs
    this.bindEditorInputs();

    // Bind Universal Resume Importer & Parser
    this.bindResumeImporter();
  }

  initShellMenus() {
    const menus = [
      { button: document.getElementById('btn-editor-tools'), menu: document.getElementById('editor-tools-menu') },
      { button: document.getElementById('btn-design-menu'), menu: document.getElementById('design-menu') }
    ].filter(entry => entry.button && entry.menu);
    if (!menus.length) return;

    const closeMenu = (entry, restoreFocus = false) => {
      entry.menu.hidden = true;
      entry.button.setAttribute('aria-expanded', 'false');
      if (restoreFocus) entry.button.focus();
    };
    const closeAll = (except = null) => {
      menus.forEach(entry => { if (entry !== except) closeMenu(entry); });
    };

    menus.forEach(entry => {
      entry.button.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = entry.menu.hidden;
        closeAll(entry);
        entry.menu.hidden = !willOpen;
        entry.button.setAttribute('aria-expanded', String(willOpen));
      });
      entry.menu.addEventListener('click', (e) => {
        // Tools actions and the layout guide leave the menu; design controls
        // stay open so several settings can be adjusted in one visit.
        if (e.target.closest('.shell-menu-item')) closeMenu(entry);
      });
      entry.menu.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          closeMenu(entry, true);
        }
      });
    });

    document.addEventListener('click', (e) => {
      menus.forEach(entry => {
        if (!entry.menu.hidden && !entry.menu.contains(e.target) && !entry.button.contains(e.target)) {
          closeMenu(entry);
        }
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const open = menus.find(entry => !entry.menu.hidden);
      if (open) closeMenu(open, true);
    });

    // Accent swatches are spans in the original markup; make them operable
    // by keyboard as well as pointer.
    document.querySelectorAll('.color-swatch').forEach(swatch => {
      swatch.setAttribute('role', 'button');
      swatch.setAttribute('tabindex', '0');
      swatch.setAttribute('aria-label', swatch.getAttribute('title') || 'Accent colour');
      swatch.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          swatch.click();
        }
      });
    });
  }

  loadBenchmarkJd() {
    const profile = (typeof SAMPLE_PROFILES !== 'undefined' && SAMPLE_PROFILES[this.currentProfileId]) || (typeof SAMPLE_PROFILES !== 'undefined' && SAMPLE_PROFILES['vishal_aradhya']);
    if (profile && profile.matchingJD) {
      const jdField = document.getElementById('jd-input-text');
      if (jdField) jdField.value = profile.matchingJD.text;
      this.jdText = profile.matchingJD.text;
    }
  }

  switchTab(tabId) {
    this.activeTab = tabId;
    document.querySelectorAll('.nav-tab').forEach(tab => {
      const active = tab.getAttribute('data-tab') === tabId;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('.tab-panel').forEach(panel => {
      panel.classList.toggle('active', panel.id === `panel-${tabId}`);
    });

    // Sync Stepper Step Active State
    const step1 = document.getElementById('step-nav-resume');
    const step2 = document.getElementById('step-nav-jd');
    const step3 = document.getElementById('step-nav-tailor');
    if (step1 && step2 && step3) {
      step1.classList.toggle('active', tabId === 'content-editor');
      step2.classList.toggle('active', tabId === 'jd-analyzer');
      step3.classList.toggle('active', tabId === 'bullet-tailorer');
    }

    if (tabId === 'bullet-tailorer') {
      this.populateBulletSelectDropdown();
      this.renderKeywordSuggestions();
    }
  }

  loadSampleProfile(profileKey) {
    if (profileKey === 'blank') {
      this.currentProfileId = 'blank';
      this.resumeData = {
        id: 'blank', name: 'Your Full Name', targetTitle: 'Target Job Title',
        email: '', phone: '', location: '', linkedin: '', github: '', portfolio: '',
        summary: '', skills: { 'Technical Skills': [] },
        experience: [], projects: [], education: [], certifications: []
      };
      this.jdText = '';
      const jdField = document.getElementById('jd-input-text');
      if (jdField) jdField.value = '';
      this.populateEditor();
      this.runATSAnalysis();
      this.renderResumePreview();
      this.resetCanvasScroll();
      this.updateProfileStatusUI();
      this.updateGuidedStepper();
      this.saveSession();
      this.showToast('Started a blank resume — fill in your own details!');
      return;
    }
    if (!SAMPLE_PROFILES[profileKey]) return;
    this.currentProfileId = profileKey;
    this.resumeData = JSON.parse(JSON.stringify(SAMPLE_PROFILES[profileKey]));

    // Update JD input
    if (this.resumeData.matchingJD) {
      this.jdText = this.resumeData.matchingJD.text;
      const jdField = document.getElementById('jd-input-text');
      if (jdField) jdField.value = this.jdText;
    }

    this.populateEditor();
    this.runATSAnalysis();
    this.renderResumePreview();
    this.resetCanvasScroll();
    this.updateProfileStatusUI();
    this.updateGuidedStepper();
    this.showToast(`Loaded ${this.resumeData.name}'s profile and benchmark JD`);
    this.saveSession();
  }

  runATSAnalysis() {
    const aiKeywords = this.getCachedJDKeywords(this.jdText);
    this.atsResult = window.resumeEngine.evaluateATS(this.resumeData, this.jdText, aiKeywords);
    this.updateScoreUI();
    this.renderKeywordBadges();
    this.updateATSBreakdown();
    this.renderKeywordSuggestions();
    this.updateGuidedStepper();
    this.saveSession();
    if (!aiKeywords) this.scheduleJDAnalysis();
  }

  /* ----------------- AI JD ANALYSIS (cached per JD text) ----------------- */

  jdCacheKey(jdText) {
    const norm = String(jdText || '').replace(/\s+/g, ' ').trim().toLowerCase();
    let h = 0;
    for (let i = 0; i < norm.length; i++) h = ((h << 5) - h + norm.charCodeAt(i)) | 0;
    return `${norm.length}:${h}`;
  }

  getCachedJDKeywords(jdText) {
    if (!jdText || jdText.trim().length < 40) return null;
    const key = this.jdCacheKey(jdText);
    if (!this._jdAiCache) {
      try { this._jdAiCache = JSON.parse(localStorage.getItem('resucraft_jd_ai_cache') || '{}'); } catch (e) { this._jdAiCache = {}; }
    }
    return this._jdAiCache[key] || null;
  }

  storeJDKeywords(jdText, keywords) {
    const key = this.jdCacheKey(jdText);
    this._jdAiCache = this._jdAiCache || {};
    this._jdAiCache[key] = keywords;
    const keys = Object.keys(this._jdAiCache);
    if (keys.length > 15) delete this._jdAiCache[keys[0]];
    try { localStorage.setItem('resucraft_jd_ai_cache', JSON.stringify(this._jdAiCache)); } catch (e) { }
  }

  scheduleJDAnalysis() {
    const jd = this.jdText || '';
    if (!this.isAiEnabled() || jd.trim().length < 40 || !window.resumeParser || typeof window.resumeParser.analyzeJDWithAI !== 'function') return;
    clearTimeout(this._jdAiTimer);
    this._jdAiTimer = setTimeout(() => { this.ensureJDAnalysis().catch(() => { }); }, 900);
  }

  async ensureJDAnalysis() {
    const jd = this.jdText || '';
    if (!this.isAiEnabled() || jd.trim().length < 40) return null;
    const cached = this.getCachedJDKeywords(jd);
    if (cached) return cached;
    const key = this.jdCacheKey(jd);
    if (this._jdAiInflight && this._jdAiInflight.key === key) return this._jdAiInflight.promise;
    const promise = (async () => {
      try {
        const keywords = await window.resumeParser.analyzeJDWithAI(jd);
        this.storeJDKeywords(jd, keywords);
        if (this.jdCacheKey(this.jdText) === key) {
          this.runATSAnalysis();
          this.renderResumePreview();
        }
        return keywords;
      } catch (e) {
        return null; // local ontology extraction stays active
      } finally {
        if (this._jdAiInflight && this._jdAiInflight.key === key) this._jdAiInflight = null;
      }
    })();
    this._jdAiInflight = { key, promise };
    return promise;
  }

  updateScoreUI() {
    const hasJd = this.jdText && this.jdText.trim().length >= 15;
    const score = hasJd && this.atsResult ? this.atsResult.overallScore : 0;
    const scoreValElem = document.getElementById('ats-score-value');
    const scoreCircle = document.getElementById('ats-progress-svg-circle');
    const scoreBadge = document.getElementById('ats-score-rating');
    const resultsScoreBadge = document.getElementById('results-score-badge');

    if (!hasJd) {
      if (scoreValElem) scoreValElem.innerText = '—';
      if (scoreCircle) {
        scoreCircle.style.strokeDashoffset = 264;
        scoreCircle.style.stroke = '#CBD5E1';
      }
      if (scoreBadge) {
        scoreBadge.innerHTML = '<span class="badge badge-primary">Add a job description</span>';
      }
      if (resultsScoreBadge) resultsScoreBadge.innerText = 'Waiting for Job Description';
      return;
    }

    if (scoreValElem) {
      scoreValElem.innerText = `${score}%`;
    }
    if (resultsScoreBadge) {
      resultsScoreBadge.innerText = `${score}% Match Estimate`;
    }

    if (scoreCircle) {
      // Circumference = 2 * PI * r = 2 * 3.14159 * 42 ~= 263.89
      const circumference = 264;
      const offset = circumference - (score / 100) * circumference;
      scoreCircle.style.strokeDashoffset = offset;

      // Color tiering
      if (score >= 80) {
        scoreCircle.style.stroke = '#10b981'; // Emerald
      } else if (score >= 60) {
        scoreCircle.style.stroke = '#f59e0b'; // Amber
      } else {
        scoreCircle.style.stroke = '#ef4444'; // Red
      }
    }

    if (scoreBadge) {
      if (score >= 85) {
        scoreBadge.innerHTML = '<span class="badge badge-success">Strong</span>';
      } else if (score >= 70) {
        scoreBadge.innerHTML = '<span class="badge badge-primary">Good</span>';
      } else if (score >= 50) {
        scoreBadge.innerHTML = '<span class="badge badge-warning">Moderate</span>';
      } else {
        scoreBadge.innerHTML = '<span class="badge badge-danger">Low</span>';
      }
    }

    const mobileBadge = document.getElementById('mobile-badge-score');
    if (mobileBadge) mobileBadge.innerText = `${score}%`;
    const mobileCtaTag = document.getElementById('mobile-cta-score-tag');
    if (mobileCtaTag) mobileCtaTag.innerText = `Match Estimate: ${score}%`;
  }

  renderKeywordBadges() {
    const foundContainer = document.getElementById('matched-keywords-container');
    const missingContainer = document.getElementById('missing-keywords-container');

    if (!this.atsResult) return;

    // Found Keywords
    if (foundContainer) {
      if (this.atsResult.foundKeywords.length === 0) {
        foundContainer.innerHTML = '<p class="empty-state-text">No matched keywords yet. Paste a JD or add relevant skills.</p>';
      } else {
        foundContainer.innerHTML = this.atsResult.foundKeywords.map(k => `
          <span class="kw-tag matched" title="${this.escapeHtml(k.priorityLabel || 'Matched Skill')}">
            <span class="kw-dot"></span>
            <strong>${this.escapeHtml(k.term)}</strong>
            <span class="kw-freq">${k.priorityTier === 'knockout' ? 'Must-Have' : 'Matched'}</span>
          </span>
        `).join('');
      }
    }

    // Missing Keywords
    if (missingContainer) {
      if (this.atsResult.missingKeywords.length === 0) {
        missingContainer.innerHTML = '<p class="empty-state-text success">Outstanding! You have matched all essential keywords from this JD (100% Match).</p>';
      } else {
        missingContainer.innerHTML = this.atsResult.missingKeywords.map(k => `
          <div class="missing-kw-card">
            <div class="missing-kw-info">
              <span class="missing-badge ${['knockout','high','valued'].includes(k.priorityTier) ? k.priorityTier : ''}">${this.escapeHtml(k.priorityLabel || 'Missing')}</span>
              <strong class="missing-term">${this.escapeHtml(k.term)}</strong>
              <span class="missing-cat">${this.escapeHtml(k.category)}</span>
              <span class="missing-cat">${this.escapeHtml(window.resumeEngine && window.resumeEngine.classifyKeywordEvidence ? window.resumeEngine.classifyKeywordEvidence(this.resumeData, k).label : 'Confirm first')}</span>
            </div>
            <div class="missing-actions">
              <button class="btn-micro btn-success btn-add-skill" data-kw="${this.escapeHtml(k.term)}" title="Add directly to Technical Skills Matrix">+ Add to Skills</button>
              <button class="btn-micro btn-primary btn-weave-role" data-kw="${this.escapeHtml(k.term)}" title="Instantly weave into experience bullet with Google XYZ formula">Weave into Role</button>
              <button class="btn-micro btn-tailor-kw" data-kw="${this.escapeHtml(k.term)}" title="Customize in Bullet Tailorer">Customize</button>
            </div>
          </div>
        `).join('');

        // Bind quick actions
        missingContainer.querySelectorAll('.btn-add-skill').forEach(btn => {
          btn.addEventListener('click', (e) => {
            const kw = e.currentTarget.getAttribute('data-kw');
            this.addKeywordToSkills(kw);
          });
        });

        missingContainer.querySelectorAll('.btn-weave-role').forEach(btn => {
          btn.addEventListener('click', (e) => {
            const kw = e.currentTarget.getAttribute('data-kw');
            this.weaveKeywordIntoExperience(kw);
          });
        });

        missingContainer.querySelectorAll('.btn-tailor-kw').forEach(btn => {
          btn.addEventListener('click', (e) => {
            const kw = e.currentTarget.getAttribute('data-kw');
            this.switchTab('bullet-tailorer');
            const targetKwInput = document.getElementById('tailor-target-keyword');
            if (targetKwInput) targetKwInput.value = kw;
            this.runBulletTailorer();
          });
        });
      }
    }
  }

  updateATSBreakdown() {
    if (!this.atsResult) return;
    const { keywordCoverageScore, hardSkillsScore, quantificationScore, actionVerbScore, breakdown } = this.atsResult;

    const setMeter = (id, val, text) => {
      const bar = document.getElementById(`${id}-bar`);
      const valElem = document.getElementById(`${id}-val`);
      if (bar) bar.style.width = `${val || 0}%`;
      if (valElem) valElem.innerText = text || `${val || 0}%`;
    };

    const bCount = breakdown ? `(${breakdown.matchedCount || 0}/${breakdown.totalCount || 0})` : '';
    setMeter('cov-score', keywordCoverageScore, `${keywordCoverageScore || 0}% ${bCount}`);
    setMeter('tech-score', hardSkillsScore, `${hardSkillsScore || 0}%`);
    const qCount = (this.atsResult.bulletStats && this.atsResult.bulletStats.quantifiedBullets !== undefined) ? ` (${this.atsResult.bulletStats.quantifiedBullets} bullets)` : '';
    setMeter('quant-score', quantificationScore, `${quantificationScore || 0}%${qCount}`);
    setMeter('verb-score', actionVerbScore, `${actionVerbScore || 0}%`);
  }

  /* ----------------- 1-CLICK AUTO TAILOR ACTIONS ----------------- */

  restoreOriginalResume() {
    if (this._preTailorSnapshot) {
      this.resumeData = JSON.parse(JSON.stringify(this._preTailorSnapshot));
      this._preTailorSnapshot = null;
      this.populateEditor();
      this.runATSAnalysis();
      this.renderResumePreview();
      this.resetCanvasScroll();
      this.showToast('Undid the last tailoring changes.', 'info');
      return;
    }
    const original = (this.isCustomResume && this.originalResumeSnapshot)
      ? this.originalResumeSnapshot
      : (SAMPLE_PROFILES[this.currentProfileId] || SAMPLE_PROFILES.vishal_aradhya);
    this.resumeData = JSON.parse(JSON.stringify(original));

    this.populateEditor();
    this.runATSAnalysis();
    this.renderResumePreview();
    this.resetCanvasScroll();
    this.showToast('↺ Restored original resume! All custom modifications and added keywords reset.', 'info');
    this.saveSession();
  }

  async polishTailoredTargetsWithAI(targets, jdText = '') {
    if (!this.isAiEnabled() || !Array.isArray(targets) || targets.length === 0) return;
    const seq = (this._tailorSeq = (this._tailorSeq || 0) + 1);
    try {
      const payload = {
        mode: 'tailor',
        jdText: jdText || this.jdText || '',
        keywords: Array.from(new Set(targets.flatMap(t => t.keywords || []))).slice(0, 4),
        bullets: targets.map(t => ({
          expIdx: t.expIdx,
          bIdx: t.bIdx,
          role: t.title || '',
          company: t.company || '',
          text: t.origBullet
        }))
      };
      const data = await window.resumeParser.postAI(payload, 45000);
      const tailoredList = data && Array.isArray(data.tailoredBullets) ? data.tailoredBullets : [];
      if (seq !== this._tailorSeq || tailoredList.length === 0) return;

      let applied = 0;
      for (const item of tailoredList) {
        const exp = this.resumeData?.experience?.[item.expIdx];
        if (!exp || !Array.isArray(exp.bullets) || typeof item.text !== 'string') continue;
        const cleanAi = item.text.replace(/^[•\-*\s]+/, '').trim();
        const origObj = targets.find(t => t.expIdx === item.expIdx && t.bIdx === item.bIdx);
        if (!origObj || cleanAi.length < 20 || cleanAi.length > Math.max(origObj.origBullet.length * 1.45, 220)) continue;

        // Verify all quantitative metrics from the candidate's original bullet remain intact
        const origNums = origObj.origBullet.match(/\b\d+(?:\.\d+)?[%kKmMbB+]?/g) || [];
        const keepsAllNums = origNums.every(n => cleanAi.includes(n));
        if (!keepsAllNums) continue;

        exp.bullets[item.bIdx] = cleanAi;
        applied++;
      }
      if (applied > 0) {
        this.populateEditor();
        this.runATSAnalysis();
        this.renderResumePreview();
      }
    } catch (e) {
      // Offline / rate-limit fallback: deterministic rewrite already active and grammatical
    }
  }

  /**
   * Validates and applies an AI tailoring plan. Rejects any edit that drops or invents metrics,
   * touches out-of-range bullets, or adds keywords the AI judged unsupported.
   */
  applyAITailoring(plan, missingKeywords, selected = null) {
    const result = { skillsAdded: [], confirmedSkillsAdded: [], bulletsUpdated: 0, summaryUpdated: false, upskillingAdded: false, gaps: [] };
    // Skills the user explicitly claimed in the review modal ("I genuinely have / have used X").
    const confirmedLow = new Set(selected ? Array.from(selected).filter(id => String(id).startsWith('confirm-skill:')).map(id => String(id).slice('confirm-skill:'.length).toLowerCase()) : []);
    if (!plan || typeof plan !== 'object') return result;
    const data = this.resumeData;
    const missingLow = new Set((missingKeywords || []).map(k => String(k.term || k).toLowerCase()));
    const decisions = Array.isArray(plan.decisions) ? plan.decisions : [];
    const unsupported = new Set(decisions.filter(d => d && d.status === 'unsupported').map(d => String(d.term || '').toLowerCase()));
    (Array.isArray(plan.gaps) ? plan.gaps : []).forEach(g => unsupported.add(String(g || '').toLowerCase()));

    // Deterministic safety lock: never fabricate concrete named tools/platforms/languages absent from the original resume
    const origFlat = window.resumeEngine ? window.resumeEngine.flattenResumeText(data) : JSON.stringify(data);
    const hasNamedTermInResume = (term) => {
      const low = String(term || '').toLowerCase().trim();
      const ent = window.resumeEngine?.ontology?.find(e => e.canonical.toLowerCase() === low || (e.aliases && e.aliases.includes(low)));
      const probes = ent ? [ent.canonical, ...(ent.aliases || [])] : [term];
      return probes.some(p => {
        const esc = String(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(^|[^a-zA-Z0-9])${esc}([^a-zA-Z0-9]|$)`, 'i').test(origFlat);
      });
    };
    const blockedTools = new Set();
    for (const k of (missingKeywords || [])) {
      const term = String(k.term || k).trim();
      const low = term.toLowerCase();
      const ent = window.resumeEngine?.ontology?.find(e => e.canonical.toLowerCase() === low || (e.aliases && e.aliases.includes(low)));
      const isNamedTech = Boolean(ent && ['tool', 'platform', 'language'].includes(ent.skillType));
      if (isNamedTech && !hasNamedTermInResume(term)) {
        unsupported.add(low);
        blockedTools.add(low);
      }
    }
    for (const low of confirmedLow) blockedTools.delete(low);
    const mentionsBlockedTool = (txt) => Array.from(blockedTools).some(t => {
      const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|[^a-zA-Z0-9])${esc}([^a-zA-Z0-9]|$)`, 'i').test(txt);
    });

    result.gaps = Array.from(unsupported).filter(Boolean)
      .map(low => (missingKeywords || []).find(k => String(k.term || k).toLowerCase() === low))
      .filter(Boolean).map(k => k.term || k);

    const nums = (s) => (String(s || '').match(/\d+(?:[.,]\d+)?/g) || []);
    const badPhrasing = /while sustaining|\b(\w{3,})\s+\1\b|leveraging [^.]*,[^.]*, and/i;

    // 1. Skills (only evidenced/adjacent keywords that were actually missing)
    if (!data.skills || Array.isArray(data.skills)) data.skills = data.skills && Array.isArray(data.skills) ? { 'Technical Skills': data.skills } : {};
    const existingAll = new Set(Object.values(data.skills).flat().map(s => String(s).toLowerCase()));
    for (const s of (Array.isArray(plan.skillsToAdd) ? plan.skillsToAdd : [])) {
      const term = String((s && s.term) || '').trim();
      const low = term.toLowerCase();
      if (!term || !missingLow.has(low) || unsupported.has(low) || existingAll.has(low)) continue;
      if (selected && !selected.has(`skill:${low}`)) continue;
      const wanted = String(s.targetCategory || '').trim();
      let cat = Object.keys(data.skills).find(c => c.toLowerCase() === wanted.toLowerCase());
      if (!cat) {
        const ent = window.resumeEngine.ontology.find(e => e.canonical.toLowerCase() === low);
        cat = (wanted && wanted.length <= 40 && !ent) ? wanted : window.resumeEngine.resolveTargetCategory(data.skills, ent, { category: wanted || 'Core Competencies' });
      }
      if (!data.skills[cat]) data.skills[cat] = [];
      data.skills[cat].push(term);
      existingAll.add(low);
      result.skillsAdded.push(term);
    }

    // 1b. User-confirmed gap skills: only terms that were JD gaps the user
    // explicitly claimed in the review modal. Unticked gaps stay out.
    for (const low of confirmedLow) {
      if (!missingLow.has(low) || !unsupported.has(low) || existingAll.has(low)) continue;
      const kw = (missingKeywords || []).find(k => String(k.term || k).toLowerCase() === low);
      const term = String((kw && (kw.term || kw)) || low).trim();
      const ent = window.resumeEngine?.ontology?.find(e => e.canonical.toLowerCase() === low || (e.aliases && e.aliases.includes(low)));
      const cat = window.resumeEngine
        ? window.resumeEngine.resolveTargetCategory(data.skills, ent, { category: (kw && kw.category) || (ent && ent.category) || 'Core Competencies' })
        : 'Core Competencies';
      if (!data.skills[cat]) data.skills[cat] = [];
      data.skills[cat].push(ent ? ent.canonical : term);
      existingAll.add(low);
      result.skillsAdded.push(ent ? ent.canonical : term);
      result.confirmedSkillsAdded.push(ent ? ent.canonical : term);
    }

    // 2. Bullet edits (max 4 total, 2 per role, metric-preserving, no invented metrics)
    const allowedExtraNums = new Set([
      ...nums((missingKeywords || []).map(k => k.term || k).join(' ')),
      ...nums(Object.values(data.skills || {}).flat().join(' '))
    ]);
    const metricTokens = (s) => (String(s || '').match(/(?:[$₹€£]\s*\d[\d.,]*[kKmMbB]?|\d+(?:[.,]\d+)?\s*(?:%|\+|x\b|k\b|m\b|cr\b|lakh))/gi) || []);
    const perRole = {};
    for (const ed of (Array.isArray(plan.bulletEdits) ? plan.bulletEdits : []).slice(0, 6)) {
      if (result.bulletsUpdated >= 4) break;
      if (selected && !selected.has(`bullet:${ed.expIdx}:${ed.bIdx}`)) continue;
      const exp = data.experience && data.experience[ed.expIdx];
      const orig = exp && Array.isArray(exp.bullets) ? exp.bullets[ed.bIdx] : null;
      if (typeof orig !== 'string' || typeof ed.text !== 'string') continue;
      if ((perRole[ed.expIdx] || 0) >= 2) continue;
      const text = ed.text.replace(/^[•\-*\s]+/, '').replace(/\s+/g, ' ').trim();
      if (text.length < 25 || text.length > Math.min(380, Math.max(orig.length * 1.7, orig.length + 90))) continue;
      if (badPhrasing.test(text) || mentionsBlockedTool(text)) continue;
      const o = nums(orig), n = nums(text);
      const keepsAllOrig = o.every(x => text.includes(x));
      const noInventedNums = n.every(x => orig.includes(x) || allowedExtraNums.has(x));
      const noInventedMetrics = metricTokens(text).every(m => orig.toLowerCase().includes(m.toLowerCase().replace(/\s+/g, '')) || orig.toLowerCase().includes(m.toLowerCase()));
      if (!keepsAllOrig || !noInventedNums || !noInventedMetrics) continue;
      exp.bullets[ed.bIdx] = text;
      perRole[ed.expIdx] = (perRole[ed.expIdx] || 0) + 1;
      result.bulletsUpdated++;
    }

    // 3. Summary (keeps all original numbers, invents none)
    if (typeof plan.summary === 'string' && (!selected || selected.has('summary'))) {
      const newSum = plan.summary.replace(/\s+/g, ' ').trim();
      const origSum = String(data.summary || '');
      const resumeNums = new Set(nums(JSON.stringify(data)));
      const okLen = newSum.length >= 60 && newSum.length <= 800;
      const keepsNums = nums(origSum).every(x => newSum.includes(x));
      const inventsNone = nums(newSum).every(x => resumeNums.has(x));
      if (okLen && keepsNums && inventsNone && !badPhrasing.test(newSum) && !mentionsBlockedTool(newSum) && newSum !== origSum.trim()) {
        data.summary = newSum;
        result.summaryUpdated = true;
      }
    }

    // 4. Optional honest upskilling line for remaining (unconfirmed) gaps.
    if (selected && selected.has('upskilling')) {
      const remaining = result.gaps.filter(g => !confirmedLow.has(String(g).toLowerCase())).slice(0, 3);
      if (remaining.length) {
        const list = remaining.length === 1 ? remaining[0]
          : remaining.slice(0, -1).join(', ') + ' and ' + remaining[remaining.length - 1];
        const sentence = `Actively upskilling in ${list}.`;
        const cur = String(data.summary || '').trim();
        if (!cur.toLowerCase().includes('actively upskilling in')) {
          data.summary = cur ? `${cur.replace(/\s+$/, '')} ${sentence}` : sentence;
          result.upskillingAdded = true;
        }
      }
    }
    return result;
  }

  async autoTailorAll() {
    if (!this.isAiEnabled()) {
      this.showToast('Gemini AI is off. Enable “Allow Gemini AI processing” before using AI tailoring, or edit/add skills manually.', 'info');
      return;
    }
    if (this._tailorInFlight) return;
    this._tailorInFlight = true;
    const btn = document.getElementById('btn-auto-tailor-all');
    const btnLabel = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = 'Preparing preview...'; }
    try {
      // Make sure the JD has been analyzed by AI so we only target real requirements
      if (!this.getCachedJDKeywords(this.jdText)) {
        await Promise.race([this.ensureJDAnalysis(), new Promise(r => setTimeout(r, 30000))]);
      }
      this.runATSAnalysis();
      if (!this.atsResult || !this.atsResult.missingKeywords || this.atsResult.missingKeywords.length === 0) {
        this.showToast('Your resume already matches all key requirements for this JD!', 'info');
        return;
      }
      const missing = [...this.atsResult.missingKeywords];
      this._preTailorSnapshot = JSON.parse(JSON.stringify(this.resumeData));

      let plan = null;
      let lastTailorErr = null;
      for (let attempt = 0; attempt < 2 && !plan; attempt++) {
        try {
          if (attempt > 0) await new Promise(r => setTimeout(r, 1500));
          plan = await window.resumeParser.tailorWithAI(this.resumeData, missing, this.jdText);
        } catch (aiErr) {
          lastTailorErr = aiErr;
          plan = null;
        }
      }

      if (plan) {
        this.showAITailoringPreview(plan, missing);
        return;
      }

      // Never blindly stuff unsupported skills when AI is unavailable — preserve candidate honesty
      this.showToast(`AI tailoring is temporarily busy (${(lastTailorErr && lastTailorErr.message) ? lastTailorErr.message.slice(0, 80) : 'timeout'}). Your resume was not altered — please click "Add All to Resume" again.`, 'error');
    } finally {
      this._tailorInFlight = false;
      if (btn) { btn.disabled = false; btn.innerHTML = btnLabel; }
    }
  }

  addAllMissingSkills() {
    if (!this.atsResult || !this.atsResult.missingKeywords || this.atsResult.missingKeywords.length === 0) {
      this.showToast('No missing skills found to add.', 'info');
      return;
    }

    const candidates = this.atsResult.missingKeywords.slice(0, 4);
    const unconfirmed = candidates.filter(k => window.resumeEngine.classifyKeywordEvidence(this.resumeData, k).status !== 'evidenced');
    if (unconfirmed.length && !window.confirm(`Confirm truthfully: do you actually have experience with ${unconfirmed.map(k => k.term).join(', ')}? Only add skills you can defend in an interview.`)) {
      this.showToast('No skills added. Add only skills you genuinely have.', 'info');
      return;
    }
    let addedCount = 0;
    candidates.forEach(k => {
      this.addKeywordToSkills(k.term, false, true);
      addedCount++;
    });

    this.populateEditor();
    this.runATSAnalysis();
    this.renderResumePreview();
    this.showToast(`Added ${addedCount} essential skills cleanly to your Skills Matrix!`);
  }

  weaveAllMissingBullets() {
    if (!this.atsResult || !this.atsResult.missingKeywords || this.atsResult.missingKeywords.length === 0) {
      this.showToast('No missing competencies to weave.', 'info');
      return;
    }

    this.autoTailorAll();
  }

  weaveKeywordIntoExperience(keyword) {
    if (!keyword) return;
    const evidence = window.resumeEngine.classifyKeywordEvidence(this.resumeData, keyword);
    if (evidence.status !== 'evidenced' && !window.confirm(`Do you actually have experience with ${keyword}? ${evidence.reason} Only weave it into a bullet if the underlying work is true.`)) {
      this.showToast('Not added. Only claim experience you can defend.', 'info');
      return;
    }
    this._preTailorSnapshot = JSON.parse(JSON.stringify(this.resumeData));
    if (!this.resumeData.experience || this.resumeData.experience.length === 0) return;

    const woven = window.resumeEngine ? window.resumeEngine.weaveKeywordIntoExperience(this.resumeData, keyword, { confirmed: true }) : false;
    if (!woven) {
      this.showToast(`"${keyword}" is already incorporated into your experience bullets.`, 'info');
      return;
    }

    this.populateEditor();
    this.runATSAnalysis();
    this.renderResumePreview();
    if (typeof woven === 'object') {
      const exp = this.resumeData.experience[woven.expIdx];
      this.polishTailoredTargetsWithAI([{ ...woven, title: exp?.title || '', company: exp?.company || '' }], this.jdText);
    }
    this.showToast(`Integrated "${keyword}" cleanly into experience!`);
  }

  addKeywordToSkills(keyword, triggerUpdate = true, confirmed = false) {
    if (!keyword) return;
    if (triggerUpdate && !confirmed) {
      const evidence = window.resumeEngine.classifyKeywordEvidence(this.resumeData, keyword);
      if (evidence.status !== 'evidenced' && !window.confirm(`Do you actually have experience with ${keyword}? ${evidence.reason} Only add it if you can defend it in an interview.`)) {
        this.showToast('Skill not added. Only claim skills you genuinely have.', 'info');
        return;
      }
      this._preTailorSnapshot = JSON.parse(JSON.stringify(this.resumeData));
    }
    const cleanKw = keyword.trim();
    if (!cleanKw) return;

    if (!this.resumeData.skills) this.resumeData.skills = {};

    const cleanedList = (window.resumeEngine && typeof window.resumeEngine.sanitizeTailorKeywords === 'function')
      ? window.resumeEngine.sanitizeTailorKeywords([cleanKw])
      : [{ term: cleanKw, category: 'Core Competencies' }];
    const item = cleanedList[0];
    if (!item) return;

    const ontologyMatch = window.resumeEngine && window.resumeEngine.ontology ?
      window.resumeEngine.ontology.find(e =>
        e.canonical.toLowerCase() === item.term.toLowerCase() ||
        e.id === item.term.toLowerCase() ||
        e.aliases.includes(item.term.toLowerCase())
      ) : null;

    const formattedTerm = ontologyMatch ? ontologyMatch.canonical : (window.resumeEngine ? window.resumeEngine.formatTermCase(item.term) : item.term);
    const targetCat = (window.resumeEngine && typeof window.resumeEngine.resolveTargetCategory === 'function')
      ? window.resumeEngine.resolveTargetCategory(this.resumeData.skills, ontologyMatch, item)
      : (ontologyMatch ? ontologyMatch.category : 'Core Competencies');

    // Ensure category exists
    if (!this.resumeData.skills[targetCat]) {
      this.resumeData.skills[targetCat] = [];
    }

    // Check if duplicate or already present in any category
    const exists = Object.values(this.resumeData.skills).some(list =>
      Array.isArray(list) && list.some(s => s.toLowerCase() === formattedTerm.toLowerCase())
    );

    if (!exists) {
      this.resumeData.skills[targetCat].push(formattedTerm);
    }

    if (triggerUpdate) {
      this.populateEditor();
      this.runATSAnalysis();
      this.renderResumePreview();
      this.showToast(`Added "${formattedTerm}" to ${targetCat}!`);
    }
  }

  /* ----------------- BULLET TAILORER ASSISTANT ----------------- */
  populateBulletSelectDropdown() {
    const select = document.getElementById('tailor-bullet-select');
    if (!select) return;

    select.innerHTML = '';
    let index = 1;

    if (this.resumeData.experience && Array.isArray(this.resumeData.experience)) {
      this.resumeData.experience.forEach((exp, expIdx) => {
        if (exp.bullets && Array.isArray(exp.bullets)) {
          exp.bullets.forEach((bullet, bIdx) => {
            const opt = document.createElement('option');
            opt.value = `${expIdx}:${bIdx}`;
            const shortText = bullet.length > 70 ? bullet.substring(0, 70) + '...' : bullet;
            opt.innerText = `[${exp.company || 'Role ' + (expIdx + 1)}] Bullet #${bIdx + 1}: ${shortText}`;
            select.appendChild(opt);
          });
        }
      });
    }

    // Set first selected bullet into preview
    this.updateTailorOriginalText();
    select.onchange = () => this.updateTailorOriginalText();
  }

  updateTailorOriginalText() {
    const select = document.getElementById('tailor-bullet-select');
    const origBox = document.getElementById('tailor-original-bullet');
    if (!select || !origBox) return;
    if (!select.value) {
      origBox.innerText = "No bullet points available yet. Add an experience bullet first.";
      return;
    }

    const [expIdx, bIdx] = select.value.split(':').map(Number);
    const exp = this.resumeData.experience[expIdx];
    if (exp && exp.bullets && exp.bullets[bIdx]) {
      origBox.innerText = exp.bullets[bIdx];
    }
  }

  runBulletTailorer() {
    const select = document.getElementById('tailor-bullet-select');
    const origBox = document.getElementById('tailor-original-bullet');
    const kwInput = document.getElementById('tailor-target-keyword');
    const resultsContainer = document.getElementById('tailor-results-container');

    if (!select || !origBox || !resultsContainer) return;
    if (!select.value) {
      this.showToast('Please add or select an experience bullet point first.', 'info');
      return;
    }

    const [expIdx, bIdx] = select.value.split(':').map(Number);
    const exp = this.resumeData.experience[expIdx];
    const originalText = exp && exp.bullets ? exp.bullets[bIdx] : origBox.innerText;

    // Collect target keywords (from manual input or missing keywords)
    let targetKeywords = [];
    if (kwInput && kwInput.value.trim()) {
      targetKeywords = kwInput.value.split(',').map(s => s.trim());
    } else if (this.atsResult && this.atsResult.missingKeywords.length > 0) {
      targetKeywords = this.atsResult.missingKeywords.slice(0, 3).map(k => k.term);
    } else {
      this.showToast('Paste a job description or type target keywords above to rewrite this bullet.', 'info');
      return;
    }

    const unsupported = targetKeywords.filter(kw => window.resumeEngine.classifyKeywordEvidence(this.resumeData, kw).status !== 'evidenced');
    if (unsupported.length && !window.confirm(`No clear evidence for ${unsupported.join(', ')} was found in your resume. Only weave ${unsupported.length === 1 ? 'it' : 'them'} into a bullet if the underlying work is true and you can defend it in an interview. Continue?`)) {
      this.showToast('Tailoring cancelled — no unsupported skill was added.', 'info');
      return;
    }
    const variations = window.resumeEngine.tailorBullet(originalText, targetKeywords, exp ? exp.title : "", exp ? exp.company : "");

    resultsContainer.innerHTML = `
      <div class="tailor-results-header">
        <h4>AI-Optimized Google XYZ Variations wrt Target JD:</h4>
        <span class="target-kw-badge">Targeting: <strong>${this.escapeHtml(targetKeywords.join(', '))}</strong></span>
      </div>
      <div class="variations-grid">
        ${variations.map(v => `
          <div class="variation-card">
            <div class="var-header">
              <span class="var-label">${this.escapeHtml(v.label)}</span>
              <span class="var-boost">${this.escapeHtml(v.metricBoost)}</span>
            </div>
            <p class="var-text" id="text-${this.escapeHtml(v.id)}">${this.escapeHtml(v.text)}</p>
            <div class="var-footer">
              <span class="var-keywords">Keywords included: ${this.escapeHtml((v.addedKeywords || []).join(', '))}</span>
              <button class="btn btn-secondary btn-sm btn-accept-bullet" data-var="${this.escapeHtml(v.id)}">
                Accept & Replace in Resume
              </button>
            </div>
          </div>
        `).join('')}
      </div>
    `;

    // Bind accept buttons
    resultsContainer.querySelectorAll('.btn-accept-bullet').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const varId = e.currentTarget.getAttribute('data-var');
        const chosenText = document.getElementById(`text-${varId}`).innerText;
        this.replaceBullet(expIdx, bIdx, chosenText);
      });
    });
  }

  replaceBullet(expIdx, bIdx, newText) {
    if (this.resumeData.experience[expIdx] && this.resumeData.experience[expIdx].bullets) {
      const previousText = this.resumeData.experience[expIdx].bullets[bIdx];
      this.lastReplacedBullet = { expIdx, bIdx, previousText, newText };
      this.resumeData.experience[expIdx].bullets[bIdx] = newText;
      this.populateEditor();
      this.runATSAnalysis();
      this.renderResumePreview();
      this.updateTailorOriginalText();
      this.showToast('Replaced bullet with XYZ formula! Click Undo if needed.', 'success', true);
    }
  }

  undoLastBulletReplace() {
    if (!this.lastReplacedBullet) return;
    const { expIdx, bIdx, previousText } = this.lastReplacedBullet;
    if (this.resumeData.experience[expIdx] && this.resumeData.experience[expIdx].bullets) {
      this.resumeData.experience[expIdx].bullets[bIdx] = previousText;
      this.lastReplacedBullet = null;
    try { this.aiConsent = localStorage.getItem('resucraft_ai_consent') === 'true'; } catch (e) { this.aiConsent = false; }
    if (window.resumeParser && typeof window.resumeParser.migrateLegacyGeminiKey === 'function') window.resumeParser.migrateLegacyGeminiKey();
      this.populateEditor();
      this.runATSAnalysis();
      this.renderResumePreview();
      this.updateTailorOriginalText();
      this.showToast('↺ Restored previous bullet text', 'info');
    }
  }

  generateSmartSummary() {
    // Never claim missing JD skills in the summary. Only evidenced
    // keywords may be mirrored; gaps go through confirm-to-add.
    const topKeywords = this.atsResult && this.atsResult.foundKeywords && this.atsResult.foundKeywords.length > 0 ?
      this.atsResult.foundKeywords : Object.values(this.resumeData.skills || {}).flat().slice(0, 4);

    const summaries = window.resumeEngine.generateTailoredSummaries(
      this.resumeData.name,
      this.resumeData.targetTitle,
      "3+",
      topKeywords,
      this.resumeData.summary,
      { resumeData: this.resumeData }
    );

    const chosenSummary = summaries[0].text;
    this.resumeData.summary = chosenSummary;
    const summaryInput = document.getElementById('input-summary');
    if (summaryInput) summaryInput.value = chosenSummary;

    this.runATSAnalysis();
    this.renderResumePreview();
    this.showToast('Generated tailored executive summary aligned with target JD!');
  }

  /* ----------------- CONTENT EDITOR ----------------- */
  // Migration for resumes parsed before projects had a period field:
  // an exact-date role/tech (or date glued to the title) becomes the
  // period, so already-parsed resumes fix themselves on refresh.
  repairProjectPeriods() {
    const projects = (this.resumeData && this.resumeData.projects) || [];
    const normalize = (window.resumeTemplates && window.resumeTemplates.normalizeProject)
      ? (p) => window.resumeTemplates.normalizeProject(p)
      : (p) => p;
    this.resumeData.projects = projects.map(p => ({ ...p, ...normalize(p) }));
  }

  populateEditor() {
    this.repairProjectPeriods();
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val || '';
    };

    setVal('input-name', this.resumeData.name);
    setVal('input-target-title', this.resumeData.targetTitle);
    setVal('input-email', this.resumeData.email);
    setVal('input-phone', this.resumeData.phone);
    setVal('input-location', this.resumeData.location);
    setVal('input-linkedin', this.resumeData.linkedin);
    setVal('input-github', this.resumeData.github);
    setVal('input-portfolio', this.resumeData.portfolio);
    setVal('input-summary', this.resumeData.summary);

    this.renderEditorExperienceList();
    this.renderEditorSkillsList();
    this.renderEditorProjectsList();
    this.renderEditorEducationList();
    this.renderEditorCertsList();
    this.updateAccordionBadges();
  }

  bindEditorInputs() {
    const bindSync = (id, prop) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', () => {
          this.resumeData[prop] = el.value;
          if (prop === 'name') {
            this.updateProfileStatusUI();
          }
          this.runATSAnalysis();
          this.renderResumePreview();
        });
      }
    };

    bindSync('input-name', 'name');
    bindSync('input-target-title', 'targetTitle');
    bindSync('input-email', 'email');
    bindSync('input-phone', 'phone');
    bindSync('input-location', 'location');
    bindSync('input-linkedin', 'linkedin');
    bindSync('input-github', 'github');
    bindSync('input-portfolio', 'portfolio');
    bindSync('input-summary', 'summary');

    // Add experience button
    const addExpBtn = document.getElementById('btn-add-experience');
    if (addExpBtn) {
      addExpBtn.addEventListener('click', () => {
        if (!this.resumeData.experience) this.resumeData.experience = [];
        this.resumeData.experience.unshift({
          id: `exp-${Date.now()}`,
          title: "Senior Role Title",
          company: "Company Name",
          location: "City, State",
          period: "2024 - Present",
          bullets: [
            "Architected and deployed scalable system resulting in 40% performance gain.",
            "Collaborated with cross-functional teams to deliver key roadmap deliverables on time."
          ]
        });
        this.renderEditorExperienceList();
        this.runATSAnalysis();
        this.renderResumePreview();
        this.showToast('Added new experience entry');
      });
    }

    // Add project button
    const addProjBtn = document.getElementById('btn-add-project');
    if (addProjBtn) {
      addProjBtn.addEventListener('click', () => {
        if (!this.resumeData.projects) this.resumeData.projects = [];
        this.resumeData.projects.unshift({
          id: `proj-${Date.now()}`,
          name: "Innovative System Project",
          role: "Lead Creator",
          period: "",
          tech: "React, Node.js, AWS",
          link: "github.com/example/project",
          bullets: [
            "Built distributed open source utility with over 500 active users."
          ]
        });
        this.renderEditorProjectsList();
        this.runATSAnalysis();
        this.renderResumePreview();
        this.showToast('Added new project entry');
      });
    }

    // Add education button
    const addEduBtn = document.getElementById('btn-add-education');
    if (addEduBtn) {
      addEduBtn.addEventListener('click', () => {
        if (!this.resumeData.education) this.resumeData.education = [];
        this.resumeData.education.push({ id: `edu-${Date.now()}`, degree: '', institution: '', location: '', year: '', details: '' });
        this.renderEditorEducationList();
        this.renderResumePreview();
        this.showToast('Added new education entry');
      });
    }

    // Add certification button
    const addCertBtn = document.getElementById('btn-add-cert');
    if (addCertBtn) {
      addCertBtn.addEventListener('click', () => {
        if (!this.resumeData.certifications) this.resumeData.certifications = [];
        this.resumeData.certifications.push('');
        this.renderEditorCertsList();
        this.renderResumePreview();
        this.showToast('Added new certification entry');
      });
    }
  }

  bindResumeImporter() {
    const modal = document.getElementById('modal-resume-import');
    const openBtn = document.getElementById('btn-open-resume-importer');
    const bannerOpenBtn = document.getElementById('btn-banner-import-resume');
    const bannerBlankBtn = document.getElementById('btn-banner-blank-resume');
    const closeBtn = document.getElementById('btn-close-import-modal');
    const cancelBtn = document.getElementById('btn-cancel-import');
    const tabFile = document.getElementById('modal-tab-file');
    const tabPaste = document.getElementById('modal-tab-paste');
    const contentFile = document.getElementById('modal-content-file');
    const contentPaste = document.getElementById('modal-content-paste');
    const fileDropzone = document.getElementById('resume-file-dropzone');
    const fileInput = document.getElementById('resume-file-input');
    const browseBtn = document.getElementById('btn-browse-resume-file');
    const pasteTextarea = document.getElementById('import-paste-textarea');
    const submitBtn = document.getElementById('btn-submit-import');
    const previewBox = document.getElementById('import-preview-box');
    const previewStats = document.getElementById('import-preview-stats');
    const fileStatus = document.getElementById('dropzone-file-status');

    let currentParsedData = null;

    const openModal = () => {
      if (modal) modal.style.display = 'flex';
      currentParsedData = null;
      if (submitBtn) submitBtn.disabled = true;
      if (previewBox) previewBox.style.display = 'none';
      if (fileStatus) fileStatus.innerText = '';
    };
    this.openResumeImporter = openModal;

    const closeModal = () => {
      if (modal) modal.style.display = 'none';
    };

    if (openBtn) openBtn.addEventListener('click', openModal);
    if (bannerOpenBtn) bannerOpenBtn.addEventListener('click', openModal);
    if (bannerBlankBtn) bannerBlankBtn.addEventListener('click', () => {
      this.loadSampleProfile('blank');
      const select = document.getElementById('sample-profile-select');
      if (select) select.value = 'blank';
    });

    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    if (cancelBtn) cancelBtn.addEventListener('click', closeModal);

    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal();
      });
    }

    // Modal Tabs
    if (tabFile && tabPaste) {
      tabFile.addEventListener('click', () => {
        tabFile.classList.add('active');
        tabPaste.classList.remove('active');
        if (contentFile) contentFile.classList.add('active');
        if (contentPaste) contentPaste.classList.remove('active');
      });

      tabPaste.addEventListener('click', () => {
        tabPaste.classList.add('active');
        tabFile.classList.remove('active');
        if (contentPaste) contentPaste.classList.add('active');
        if (contentFile) contentFile.classList.remove('active');
      });
    }

    let lastExtractedRawText = '';

    const showParsedPreview = (data, isAi = false) => {
      currentParsedData = data;
      if (!data) return;

      const expCount = data.experience ? data.experience.length : 0;
      let skillCount = 0;
      if (data.skills) {
        if (Array.isArray(data.skills)) {
          skillCount = data.skills.length;
        } else {
          Object.values(data.skills).forEach(arr => skillCount += (Array.isArray(arr) ? arr.length : 0));
        }
      }
      const eduCount = data.education ? data.education.length : 0;
      const certCount = data.certifications ? data.certifications.length : 0;
      const projCount = data.projects ? data.projects.length : 0;

      if (previewBox && previewStats) {
        previewBox.style.display = 'block';

        previewStats.innerHTML = `
          <span class="stat-pill">Name: <strong>${this.escapeHtml(data.name || 'Candidate')}</strong></span>
          ${data.targetTitle ? `<span class="stat-pill">Title: <strong>${this.escapeHtml(data.targetTitle)}</strong></span>` : ''}
          <span class="stat-pill">Roles: <strong>${expCount}</strong></span>
          ${projCount > 0 ? `<span class="stat-pill">Projects: <strong>${projCount}</strong></span>` : ''}
          <span class="stat-pill">Skills: <strong>${skillCount}</strong></span>
          <span class="stat-pill">Education: <strong>${eduCount}</strong></span>
          ${certCount > 0 ? `<span class="stat-pill">Certs: <strong>${certCount}</strong></span>` : ''}
          ${data.email ? `<span class="stat-pill">${this.escapeHtml(data.email)}</span>` : ''}
        `;
      }
      if (submitBtn) submitBtn.disabled = false;

      // Update Scanner Box 1 Loaded State
      const scannerDrop = document.getElementById('scanner-dropzone');
      const scannerLoaded = document.getElementById('scanner-resume-loaded');
      const srlName = document.getElementById('srl-candidate-name');
      const srlMeta = document.getElementById('srl-candidate-meta');
      const srlRoles = document.getElementById('srl-pill-roles');
      const srlSkills = document.getElementById('srl-pill-skills');
      const srlAiBadge = document.getElementById('srl-pill-ai-badge');
      if (scannerDrop && scannerLoaded) {
        scannerDrop.style.display = 'none';
        scannerLoaded.style.display = 'flex';
        if (srlName) srlName.innerText = (data.name || 'Candidate Resume') + ' Loaded';
        if (srlMeta) srlMeta.innerText = isAi ? 'Extracted with Gemini Flash AI' : (data.targetTitle || 'Parsed Resume');
        if (srlRoles) srlRoles.innerText = `${expCount} Roles`;
        if (srlSkills) srlSkills.innerText = `${skillCount} Skills`;
        if (srlAiBadge) srlAiBadge.innerText = isAi ? 'Gemini AI Verified' : 'Ready to Match';
      }

      // Store in current app state
      this.resumeData = JSON.parse(JSON.stringify(data));
      this.isCustomResume = true;
      this.hasUserLoadedResume = true;
      this.currentProfileId = 'custom';
      this.updateProfileStatusUI();
    };

    // AI Deep Parse Controls
    const aiDeepParseBtn = document.getElementById('btn-ai-deep-parse');
    const aiStatus = document.getElementById('ai-deep-parse-status');
    const scannerBoxStatus = document.getElementById('scanner-box-status');
    const scannerDropStatus = document.getElementById('scanner-dropzone-file-status');
    const aiKeyBox = document.getElementById('ai-key-config-box');
    const userKeyInput = document.getElementById('input-user-gemini-key');
    const saveKeyBtn = document.getElementById('btn-save-gemini-key');

    if (userKeyInput) {
      const storedKey = window.resumeParser && typeof window.resumeParser.getStoredGeminiKey === 'function' ? window.resumeParser.getStoredGeminiKey() : '';
      userKeyInput.value = storedKey;
    }

    const runAiDeepParse = async (customKey = '') => {
      this.setAiEnabled(true); // Clicking an explicit AI action is the opt-in.
      const textToParse = lastExtractedRawText || this._lastExtractedRawText || (pasteTextarea ? pasteTextarea.value.trim() : '');
      const hasVisualFile = Boolean(this._lastUploadedFile && this._lastUploadedFile.name);
      if ((!textToParse || textToParse.length < 20) && !hasVisualFile) {
        const msg = 'Please upload a resume file or paste resume text first.';
        if (aiStatus) {
          aiStatus.style.display = 'block';
          aiStatus.style.background = '#FEF2F2';
          aiStatus.style.color = '#B91C1C';
          aiStatus.innerHTML = msg;
        }
        if (scannerBoxStatus) {
          scannerBoxStatus.style.display = 'block';
          scannerBoxStatus.style.background = '#FEF2F2';
          scannerBoxStatus.style.color = '#B91C1C';
          scannerBoxStatus.innerHTML = msg;
        }
        return;
      }

      if (aiDeepParseBtn) {
        aiDeepParseBtn.disabled = true;
        aiDeepParseBtn.innerHTML = '<span>Deep Parsing with Gemini Flash...</span>';
      }
      if (aiStatus) {
        aiStatus.style.display = 'block';
        aiStatus.style.background = '#F0F9FF';
        aiStatus.style.color = '#0369A1';
        aiStatus.innerHTML = '<strong>Gemini Flash</strong> is analyzing layouts, de-duplicating text, and structuring roles...';
      }
      if (scannerBoxStatus) {
        scannerBoxStatus.style.display = 'block';
        scannerBoxStatus.style.background = '#F0F9FF';
        scannerBoxStatus.style.color = '#0369A1';
        scannerBoxStatus.innerHTML = '<strong>Gemini Flash</strong> is analyzing your resume structure & extracting metrics...';
      }

      try {
        let geminiParsed;
        let parseQuality = null;
        if (hasVisualFile) {
          const result = await window.resumeParser.parseFileWithGenAI(this._lastUploadedFile, { apiKey: keyOverride || '' });
          geminiParsed = result.parsed;
          parseQuality = result.quality;
          this._lastExtractedRawText = result.bundle.text || textToParse;
        } else {
          const rawGeminiParsed = await window.resumeParser.parseWithGemini(textToParse || '', { apiKey: keyOverride || '' });
          const localFallback = textToParse && textToParse.length >= 20 ? window.resumeParser.parseText(textToParse) : null;
          geminiParsed = window.resumeParser.sanitizeParsedResume(localFallback ? window.resumeParser.reconcileWithFallback(rawGeminiParsed, localFallback) : rawGeminiParsed, textToParse || '');
        }
        if (aiKeyBox) aiKeyBox.style.display = 'none';
        showParsedPreview(geminiParsed, true);

        const badge = document.getElementById('preview-status-badge');
        if (badge) {
          badge.innerHTML = parseQuality ? `GenAI Layout Parse Complete · Quality ${parseQuality.score}/100` : 'GenAI Layout Parse Complete';
          badge.style.color = '#047857';
        }

        if (aiStatus) {
          aiStatus.style.display = 'block';
          aiStatus.style.background = '#ECFDF5';
          aiStatus.style.color = '#047857';
          aiStatus.innerHTML = '<strong>Gemini Flash extraction complete.</strong> Structured cleanly into ATS format.';
        }
        if (scannerBoxStatus) {
          scannerBoxStatus.style.display = 'block';
          scannerBoxStatus.style.background = '#ECFDF5';
          scannerBoxStatus.style.color = '#047857';
          scannerBoxStatus.innerHTML = '<strong>Gemini Flash extraction complete.</strong> Parsed cleanly.';
          setTimeout(() => { if (scannerBoxStatus) scannerBoxStatus.style.display = 'none'; }, 4000);
        }
        if (fileStatus) {
          fileStatus.innerHTML = '<strong>Gemini Flash Parse Complete.</strong>';
        }
        if (scannerDropStatus) {
          scannerDropStatus.innerHTML = '<strong>Gemini Flash Parse Complete.</strong>';
        }
      } catch (err) {
        if (err.code === 'NO_API_KEY') {
          if (aiKeyBox) aiKeyBox.style.display = 'block';
          const noKeyMsg = '<strong>Gemini API Key Required:</strong> Configure <code>GEMINI_API_KEY</code> in Environment Variables, or enter your free Google AI Studio key below:';
          if (aiStatus) {
            aiStatus.style.display = 'block';
            aiStatus.style.background = '#FEF3C7';
            aiStatus.style.color = '#92400E';
            aiStatus.innerHTML = noKeyMsg;
          }
          if (scannerBoxStatus) {
            scannerBoxStatus.style.display = 'block';
            scannerBoxStatus.style.background = '#FEF3C7';
            scannerBoxStatus.style.color = '#92400E';
            scannerBoxStatus.innerHTML = noKeyMsg;
          }
        } else {
          const errMsg = `AI Parsing Error: ${this.escapeHtml(err.message || 'Failed to parse with Gemini')}`;
          if (aiStatus) {
            aiStatus.style.display = 'block';
            aiStatus.style.background = 'rgba(239, 68, 68, 0.15)';
            aiStatus.style.color = '#f87171';
            aiStatus.innerHTML = errMsg;
          }
          if (scannerBoxStatus) {
            scannerBoxStatus.style.display = 'block';
            scannerBoxStatus.style.background = 'rgba(239, 68, 68, 0.15)';
            scannerBoxStatus.style.color = '#f87171';
            scannerBoxStatus.innerHTML = errMsg;
          }
        }
      } finally {
        if (aiDeepParseBtn) {
          aiDeepParseBtn.disabled = false;
          aiDeepParseBtn.innerHTML = '<span>AI Deep Parse (Gemini Flash)</span>';
        }
      }
    };
    this.runAiDeepParse = runAiDeepParse;

    if (saveKeyBtn && userKeyInput) {
      saveKeyBtn.addEventListener('click', () => {
        const key = userKeyInput.value.trim();
        if (key) {
          if (window.resumeParser && typeof window.resumeParser.setStoredGeminiKey === 'function') window.resumeParser.setStoredGeminiKey(key);
          runAiDeepParse(key);
        }
      });
    }

    if (aiDeepParseBtn) {
      aiDeepParseBtn.addEventListener('click', () => {
        runAiDeepParse();
      });
    }

    // Scanner paste extraction is unified in the Box 1 controller above (no duplicate modal textarea listener)

    // File Dropzone Handling
    if (browseBtn && fileInput) {
      browseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        fileInput.click();
      });
    }

    const processFile = async (file) => {
      if (!file) return;
      this._lastUploadedFile = file;
      const isImageResume = window.resumeParser.detectResumeFormat(file) === 'image';
      if (submitBtn) submitBtn.disabled = true;
      const readingMsg = this.isAiEnabled() ? `AI is reading <strong>${this.escapeHtml(file.name)}</strong> (layout, sections, every bullet)...` : `Reading <strong>${this.escapeHtml(file.name)}</strong> locally...`;
      if (fileStatus) fileStatus.innerHTML = readingMsg;
      if (scannerDropStatus) scannerDropStatus.innerHTML = readingMsg;
      try {
        if (!window.resumeParser) {
          throw new Error('Resume parser is initializing. Please wait a moment.');
        }
        const text = isImageResume ? '' : await window.resumeParser.extractTextFromFile(file).catch(() => '');
        lastExtractedRawText = text;
        this._lastExtractedRawText = text;
        const localFallback = text && text.trim().length >= 20 ? window.resumeParser.parseText(text) : null;
        const engineCardAi = document.getElementById('engine-card-ai');
        const isAiActive = this.isAiEnabled() && engineCardAi && engineCardAi.classList.contains('active');

        if (isImageResume && !this.isAiEnabled()) {
          throw new Error('Image resumes need Gemini AI visual parsing. Select AI Deep Parse to opt in, or upload a text-based PDF/DOCX for local parsing.');
        }
        if (isAiActive || (isImageResume && this.isAiEnabled()) || (!localFallback && this.isAiEnabled())) {
          try {
            const result = await window.resumeParser.parseFileWithGenAI(file, {
              apiKey: (userKeyInput ? userKeyInput.value.trim() : '')
            });
            const finalParsed = result.parsed;
            lastExtractedRawText = result.bundle.text || text;
            this._lastExtractedRawText = lastExtractedRawText;
            const successMsg = `<strong>Gemini AI read ${this.escapeHtml(file.name)} cleanly.</strong>`;
            if (fileStatus) fileStatus.innerHTML = successMsg;
            if (scannerDropStatus) scannerDropStatus.innerHTML = successMsg;
            const badge = document.getElementById('preview-status-badge');
            if (badge) {
              badge.innerHTML = `GenAI Layout Parse Complete · Quality ${result.quality.score}/100`;
              badge.style.color = '#047857';
            }
            if (aiStatus) aiStatus.style.display = 'none';
            if (aiKeyBox) aiKeyBox.style.display = 'none';
            showParsedPreview(finalParsed, true);
            return;
          } catch (aiErr) {
            if (!localFallback) throw aiErr;
          }
        }

        const successMsg = `Extracted text from <strong>${this.escapeHtml(file.name)}</strong> with the local parser.`;
        if (fileStatus) fileStatus.innerHTML = successMsg;
        if (scannerDropStatus) scannerDropStatus.innerHTML = successMsg;
        const badge = document.getElementById('preview-status-badge');
        if (badge) {
          badge.innerHTML = 'Parsed Locally';
          badge.style.color = '#e5e5e5';
        }
        showParsedPreview(localFallback, false);
      } catch (err) {
        const errText = `Error: ${this.escapeHtml(err.message || 'Failed to read file')}`;
        if (fileStatus) fileStatus.innerHTML = errText;
        if (scannerDropStatus) scannerDropStatus.innerHTML = errText;
      }
    };

    this.runAiDeepParse = runAiDeepParse;

    const dropzones = [
      document.getElementById('resume-file-dropzone')
    ].filter(Boolean);

    dropzones.forEach(dz => {
      dz.addEventListener('click', (e) => {
        if (e.target.tagName !== 'BUTTON' && fileInput) fileInput.click();
      });

      dz.addEventListener('dragover', (e) => {
        e.preventDefault();
        dz.classList.add('dragover');
      });

      dz.addEventListener('dragleave', () => {
        dz.classList.remove('dragover');
      });

      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('dragover');
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          processFile(e.dataTransfer.files[0]);
        }
      });
    });

    if (fileInput) {
      fileInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files.length > 0) {
          processFile(e.target.files[0]);
        }
      });
    }

    // Paste Textarea Handling (debounced so typing never spams AI)
    if (pasteTextarea) {
      let modalPasteTimer = null;
      pasteTextarea.addEventListener('input', () => {
        const text = pasteTextarea.value.trim();
        lastExtractedRawText = text;
        this._lastExtractedRawText = text;
        this._lastUploadedFile = null;
        clearTimeout(modalPasteTimer);
        if (text.length > 30) {
          const parsed = window.resumeParser.parseText(text);
          const badge = document.getElementById('preview-status-badge');
          if (badge) {
            badge.innerHTML = this.isAiEnabled() ? 'Waiting for AI verification...' : 'Parsed Locally';
            badge.style.color = '#e5e5e5';
          }
          if (aiStatus) aiStatus.style.display = 'none';
          if (aiKeyBox) aiKeyBox.style.display = 'none';
          showParsedPreview(parsed);
          const engineCardAi = document.getElementById('engine-card-ai');
          const isAiActive = this.isAiEnabled() && engineCardAi && engineCardAi.classList.contains('active');
          if (isAiActive) {
            modalPasteTimer = setTimeout(() => runAiDeepParse(), 700);
          }
        } else {
          currentParsedData = null;
          if (submitBtn) submitBtn.disabled = true;
          if (previewBox) previewBox.style.display = 'none';
        }
      });
    }

    // Submit / Load Action
    if (submitBtn) {
      submitBtn.addEventListener('click', () => {
        if (!currentParsedData) return;
        this.resumeData = JSON.parse(JSON.stringify(currentParsedData));
        this.originalResumeSnapshot = JSON.parse(JSON.stringify(currentParsedData));
        this.isCustomResume = true;
        this.hasUserLoadedResume = true;
        this.currentProfileId = 'custom';

        // Update profile select dropdown
        const select = document.getElementById('sample-profile-select');
        if (select) {
          let customOpt = select.querySelector('option[value="custom"]');
          if (!customOpt) {
            customOpt = document.createElement('option');
            customOpt.value = 'custom';
            select.insertBefore(customOpt, select.firstChild);
          }
          customOpt.disabled = false;
          customOpt.hidden = false;
          customOpt.innerText = `${currentParsedData.name || 'My Resume'} (Imported)`;
          select.value = 'custom';
        }

        closeModal();
        this.populateEditor();
        this.runATSAnalysis();
        this.renderResumePreview();
        this.resetCanvasScroll();
        this.updateProfileStatusUI();
        this.updateGuidedStepper();
        this.saveSession();
        this.showToast(`Loaded ${currentParsedData.name || 'your'}'s resume! Ready to tailor with JD.`);
      });
    }
  }

  renderEditorExperienceList() {
    const container = document.getElementById('editor-experience-container');
    if (!container) return;

    if (!this.resumeData.experience || this.resumeData.experience.length === 0) {
      container.innerHTML = '<p class="empty-state-text">No experience added yet.</p>';
      return;
    }

    container.innerHTML = this.resumeData.experience.map((exp, expIdx) => `
      <div class="editor-card" data-exp-index="${expIdx}">
        <div class="editor-card-header">
          <strong>${this.escapeHtml(exp.title || 'Untitled Role')} @ ${this.escapeHtml(exp.company || 'Company')}</strong>
          <button class="btn-micro btn-danger btn-delete-exp" data-index="${expIdx}">✕ Remove</button>
        </div>
        <div class="editor-card-grid">
          <input type="text" class="form-input exp-title-input" value="${this.escapeHtml(exp.title || '')}" placeholder="Job Title" />
          <input type="text" class="form-input exp-company-input" value="${this.escapeHtml(exp.company || '')}" placeholder="Company" />
          <input type="text" class="form-input exp-period-input" value="${this.escapeHtml(exp.period || '')}" placeholder="Period (e.g. 2022 - Present)" />
          <input type="text" class="form-input exp-location-input" value="${this.escapeHtml(exp.location || '')}" placeholder="Location" />
        </div>
        <div class="editor-bullets-wrapper">
          <label class="form-label-sm">Bullet Points (Google XYZ formula recommended):</label>
          ${(exp.bullets || []).map((bullet, bIdx) => `
            <div class="bullet-edit-row">
              <textarea class="form-textarea-sm exp-bullet-input" data-exp="${expIdx}" data-bullet="${bIdx}">${this.escapeHtml(bullet)}</textarea>
              <button class="btn-micro btn-danger btn-del-bullet" data-exp="${expIdx}" data-bullet="${bIdx}">✕</button>
            </div>
          `).join('')}
          <button class="btn-micro btn-secondary btn-add-bullet" data-exp="${expIdx}">+ Add Bullet Point</button>
        </div>
      </div>
    `).join('');

    // Bind inputs within experience list
    container.querySelectorAll('.exp-title-input').forEach((input, idx) => {
      input.addEventListener('input', (e) => {
        this.resumeData.experience[idx].title = e.target.value;
        this.renderResumePreview();
      });
    });
    container.querySelectorAll('.exp-company-input').forEach((input, idx) => {
      input.addEventListener('input', (e) => {
        this.resumeData.experience[idx].company = e.target.value;
        this.renderResumePreview();
      });
    });
    container.querySelectorAll('.exp-period-input').forEach((input, idx) => {
      input.addEventListener('input', (e) => {
        this.resumeData.experience[idx].period = e.target.value;
        this.renderResumePreview();
      });
    });
    container.querySelectorAll('.exp-location-input').forEach((input, idx) => {
      input.addEventListener('input', (e) => {
        this.resumeData.experience[idx].location = e.target.value;
        this.renderResumePreview();
      });
    });

    container.querySelectorAll('.exp-bullet-input').forEach(textarea => {
      textarea.addEventListener('input', (e) => {
        const eIdx = Number(e.target.getAttribute('data-exp'));
        const bIdx = Number(e.target.getAttribute('data-bullet'));
        this.resumeData.experience[eIdx].bullets[bIdx] = e.target.value;
        this.runATSAnalysis();
        this.renderResumePreview();
      });
    });

    container.querySelectorAll('.btn-del-bullet').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const eIdx = Number(e.currentTarget.getAttribute('data-exp'));
        const bIdx = Number(e.currentTarget.getAttribute('data-bullet'));
        this.resumeData.experience[eIdx].bullets.splice(bIdx, 1);
        this.renderEditorExperienceList();
        this.runATSAnalysis();
        this.renderResumePreview();
      });
    });

    container.querySelectorAll('.btn-add-bullet').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const eIdx = Number(e.currentTarget.getAttribute('data-exp'));
        this.resumeData.experience[eIdx].bullets.push("Architected resilient solution driving 25% efficiency gains.");
        this.renderEditorExperienceList();
        this.runATSAnalysis();
        this.renderResumePreview();
      });
    });

    container.querySelectorAll('.btn-delete-exp').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const idx = Number(e.currentTarget.getAttribute('data-index'));
        this.resumeData.experience.splice(idx, 1);
        this.renderEditorExperienceList();
        this.runATSAnalysis();
        this.renderResumePreview();
        this.showToast('Removed experience item', 'info');
      });
    });
  }

  renderEditorSkillsList() {
    const container = document.getElementById('editor-skills-container');
    if (!container) return;

    if (!this.resumeData.skills) {
      container.innerHTML = '<p class="empty-state-text">No skills categorized.</p>';
      return;
    }

    let html = '';
    if (Array.isArray(this.resumeData.skills)) {
      html = `
        <div class="skills-raw-editor">
          <label class="form-label-sm">Skills (Comma separated):</label>
          <input type="text" id="raw-skills-input" class="form-input" value="${this.escapeHtml(this.resumeData.skills.join(', '))}" />
        </div>
      `;
    } else {
      html = Object.entries(this.resumeData.skills).map(([category, items]) => `
        <div class="skill-category-edit-card">
          <div class="skill-cat-header">
            <strong>${this.escapeHtml(category)}</strong>
          </div>
          <input type="text" class="form-input cat-skills-input" data-cat="${this.escapeHtml(category)}" value="${this.escapeHtml(Array.isArray(items) ? items.join(', ') : items)}" />
        </div>
      `).join('');
    }

    container.innerHTML = html;

    container.querySelectorAll('.cat-skills-input').forEach(input => {
      input.addEventListener('input', (e) => {
        const cat = e.target.getAttribute('data-cat');
        this.resumeData.skills[cat] = e.target.value.split(',').map(s => s.trim()).filter(Boolean);
        this.runATSAnalysis();
        this.renderResumePreview();
      });
    });

    const rawInput = document.getElementById('raw-skills-input');
    if (rawInput) {
      rawInput.addEventListener('input', (e) => {
        this.resumeData.skills = e.target.value.split(',').map(s => s.trim()).filter(Boolean);
        this.runATSAnalysis();
        this.renderResumePreview();
      });
    }
  }

  renderEditorProjectsList() {
    const container = document.getElementById('editor-projects-container');
    if (!container) return;

    if (!this.resumeData.projects || this.resumeData.projects.length === 0) {
      container.innerHTML = '<p class="empty-state-text">No projects added yet.</p>';
      return;
    }

    container.innerHTML = this.resumeData.projects.map((proj, pIdx) => `
      <div class="editor-card" data-proj-index="${pIdx}">
        <div class="editor-card-header">
          <strong>${this.escapeHtml(proj.name || 'Project Name')}</strong>
          <button class="btn-micro btn-danger btn-delete-proj" data-index="${pIdx}">✕ Remove</button>
        </div>
        <div class="editor-card-grid">
          <input type="text" class="form-input proj-name-input" value="${this.escapeHtml(proj.name || '')}" placeholder="Project Name" />
          <input type="text" class="form-input proj-role-input" value="${this.escapeHtml(proj.role || '')}" placeholder="Role / Responsibilities" />
          <input type="text" class="form-input proj-period-input" value="${this.escapeHtml(proj.period || '')}" placeholder="Period / Date (e.g. 07/2026)" />
          <input type="text" class="form-input proj-tech-input" value="${this.escapeHtml(proj.tech || '')}" placeholder="Tech Stack (e.g. Go, Redis, Docker)" />
          <input type="text" class="form-input proj-link-input" value="${this.escapeHtml(proj.link || '')}" placeholder="Link / URL" />
        </div>
        <div class="editor-bullets-wrapper">
          ${(proj.bullets || []).map((bullet, bIdx) => `
            <div class="bullet-edit-row">
              <textarea class="form-textarea-sm proj-bullet-input" data-proj="${pIdx}" data-bullet="${bIdx}">${this.escapeHtml(bullet)}</textarea>
            </div>
          `).join('')}
        </div>
      </div>
    `).join('');

    container.querySelectorAll('.proj-name-input').forEach((input, idx) => {
      input.addEventListener('input', (e) => {
        this.resumeData.projects[idx].name = e.target.value;
        this.renderResumePreview();
      });
    });
    container.querySelectorAll('.proj-role-input').forEach((input, idx) => {
      input.addEventListener('input', (e) => {
        this.resumeData.projects[idx].role = e.target.value;
        this.renderResumePreview();
      });
    });
    container.querySelectorAll('.proj-period-input').forEach((input, idx) => {
      input.addEventListener('input', (e) => {
        this.resumeData.projects[idx].period = e.target.value;
        this.renderResumePreview();
      });
    });
    container.querySelectorAll('.proj-tech-input').forEach((input, idx) => {
      input.addEventListener('input', (e) => {
        this.resumeData.projects[idx].tech = e.target.value;
        this.runATSAnalysis();
        this.renderResumePreview();
      });
    });
    container.querySelectorAll('.proj-link-input').forEach((input, idx) => {
      input.addEventListener('input', (e) => {
        this.resumeData.projects[idx].link = e.target.value;
        this.renderResumePreview();
      });
    });
    container.querySelectorAll('.proj-bullet-input').forEach(textarea => {
      textarea.addEventListener('input', (e) => {
        const pIdx = Number(e.target.getAttribute('data-proj'));
        const bIdx = Number(e.target.getAttribute('data-bullet'));
        this.resumeData.projects[pIdx].bullets[bIdx] = e.target.value;
        this.runATSAnalysis();
        this.renderResumePreview();
      });
    });
    container.querySelectorAll('.btn-delete-proj').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const idx = Number(e.currentTarget.getAttribute('data-index'));
        this.resumeData.projects.splice(idx, 1);
        this.renderEditorProjectsList();
        this.runATSAnalysis();
        this.renderResumePreview();
      });
    });
  }

  renderEditorEducationList() {
    const container = document.getElementById('editor-education-container');
    if (!container) return;

    if (!this.resumeData.education || this.resumeData.education.length === 0) {
      container.innerHTML = '<p class="empty-state-text">No education added yet.</p>';
      return;
    }

    container.innerHTML = this.resumeData.education.map((edu, idx) => `
      <div class="editor-card">
        <div class="editor-card-header">
          <strong>${this.escapeHtml(edu.degree || 'Degree')} — ${this.escapeHtml(edu.institution || 'Institution')}</strong>
          <button class="btn-micro btn-danger btn-delete-edu" data-index="${idx}">✕ Remove</button>
        </div>
        <div class="editor-card-grid">
          <input type="text" class="form-input edu-degree-input" value="${this.escapeHtml(edu.degree || '')}" placeholder="Degree (e.g. M.Tech in Big Data Analytics)" />
          <input type="text" class="form-input edu-inst-input" value="${this.escapeHtml(edu.institution || '')}" placeholder="Institution Name" />
          <input type="text" class="form-input edu-year-input" value="${this.escapeHtml(edu.year || '')}" placeholder="Year (e.g. 2021 - 2023)" />
          <input type="text" class="form-input edu-loc-input" value="${this.escapeHtml(edu.location || '')}" placeholder="Location (e.g. Bengaluru, India)" />
          <input type="text" class="form-input edu-details-input" value="${this.escapeHtml(edu.details || '')}" placeholder="Honors, GPA, Dissertation (optional)" style="grid-column: span 2;" />
        </div>
      </div>
    `).join('');

    container.querySelectorAll('.edu-degree-input').forEach((input, idx) => {
      input.addEventListener('input', (e) => {
        this.resumeData.education[idx].degree = e.target.value;
        this.renderResumePreview();
      });
    });
    container.querySelectorAll('.edu-inst-input').forEach((input, idx) => {
      input.addEventListener('input', (e) => {
        this.resumeData.education[idx].institution = e.target.value;
        this.renderResumePreview();
      });
    });
    container.querySelectorAll('.edu-year-input').forEach((input, idx) => {
      input.addEventListener('input', (e) => {
        this.resumeData.education[idx].year = e.target.value;
        this.renderResumePreview();
      });
    });
    container.querySelectorAll('.edu-loc-input').forEach((input, idx) => {
      input.addEventListener('input', (e) => {
        this.resumeData.education[idx].location = e.target.value;
        this.renderResumePreview();
      });
    });
    container.querySelectorAll('.edu-details-input').forEach((input, idx) => {
      input.addEventListener('input', (e) => {
        this.resumeData.education[idx].details = e.target.value;
        this.renderResumePreview();
      });
    });
    container.querySelectorAll('.btn-delete-edu').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const idx = Number(e.currentTarget.getAttribute('data-index'));
        this.resumeData.education.splice(idx, 1);
        this.renderEditorEducationList();
        this.runATSAnalysis();
        this.renderResumePreview();
        this.showToast('Education entry removed');
      });
    });
  }

  renderEditorCertsList() {
    const container = document.getElementById('editor-certs-container');
    if (!container) return;

    if (!this.resumeData.certifications || this.resumeData.certifications.length === 0) {
      container.innerHTML = '<p class="empty-state-text">No certifications added yet.</p>';
      return;
    }

    container.innerHTML = this.resumeData.certifications.map((cert, idx) => `
      <div class="bullet-edit-row">
        <input type="text" class="form-input cert-input" data-index="${idx}" value="${this.escapeHtml(cert || '')}" placeholder="e.g. AWS Certified Solutions Architect" />
        <button class="btn-micro btn-danger btn-del-cert" data-index="${idx}">✕</button>
      </div>
    `).join('');

    container.querySelectorAll('.cert-input').forEach(input => {
      input.addEventListener('input', (e) => {
        const idx = Number(e.target.getAttribute('data-index'));
        this.resumeData.certifications[idx] = e.target.value;
        this.renderResumePreview();
      });
    });
    container.querySelectorAll('.btn-del-cert').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const idx = Number(e.currentTarget.getAttribute('data-index'));
        this.resumeData.certifications.splice(idx, 1);
        this.renderEditorCertsList();
        this.renderResumePreview();
        this.showToast('Certification removed');
      });
    });
  }

  /* ----------------- LIVE RESUME CANVAS RENDERER ----------------- */
  renderResumePreview() {
    const canvas = document.getElementById('resume-canvas-body');
    if (!canvas) return;

    const matchedKeywords = this.atsResult ? this.atsResult.foundKeywords : [];
    const html = window.resumeTemplates.render(this.resumeData, matchedKeywords);
    canvas.innerHTML = html;
    this.bindInlineEditing();
    if (this.inlineEditing) this.setInlineEditing(true);

    // Check page fit status
    this.updatePageFitMeter();
    this.updateMobileCanvasScale();
    requestAnimationFrame(() => {
      this.updateMobileCanvasScale();
    });
  }

  updatePageFitMeter() {
    const resumeDoc = document.getElementById('printable-resume');
    const badge = document.getElementById('page-fit-badge');
    if (!resumeDoc || !badge) return;

    // Standard A4 pixel height approximation at 96 DPI is ~1122px
    const docHeight = resumeDoc.scrollHeight;
    const a4Height = 1122;

    if (docHeight <= a4Height + 40) {
      badge.innerHTML = '<span class="page-pill page-pill-success">1 page</span>';
    } else if (docHeight <= a4Height * 2 + 60) {
      badge.innerHTML = '<span class="page-pill page-pill-warning">2 pages</span>';
    } else {
      badge.innerHTML = '<span class="page-pill page-pill-danger">3+ pages</span>';
    }
  }

  /* ----------------- EXPORT ACTIONS ----------------- */
  setInlineEditing(enabled) {
    this.inlineEditing = !!enabled;
    const doc = document.getElementById('printable-resume');
    const btn = document.getElementById('btn-inline-edit');
    const bar = document.getElementById('inline-format-bar');
    const status = document.getElementById('inline-edit-status');
    if (doc) {
      doc.contentEditable = this.inlineEditing ? 'true' : 'false';
      doc.spellcheck = this.inlineEditing;
      doc.classList.toggle('inline-editing', this.inlineEditing);
      doc.setAttribute('aria-label', this.inlineEditing ? 'Editable resume document' : 'Resume preview');
      if (this.inlineEditing) doc.focus();
    }
    if (btn) { btn.textContent = this.inlineEditing ? '✓ Done Editing' : '✎ Edit on Page'; btn.setAttribute('aria-pressed', String(this.inlineEditing)); }
    if (bar) bar.hidden = !this.inlineEditing;
    if (status) status.textContent = this.inlineEditing ? 'Editing…' : '';
    if (!this.inlineEditing) this.syncInlineEdits();
  }

  syncInlineEdits(force = false) {
    const doc = document.getElementById('printable-resume');
    if (!doc || !this.resumeData) return;
    // Export/template switches must never reinterpret a rendered resume
    // as edits. Only sync while Edit on Page is active or after an edit.
    if (!force && !this.inlineEditing && !this._inlineDirty) return;
    const text = el => el ? el.innerText.replace(/\s+/g, ' ').trim() : '';
    const richHtml = el => {
      if (!el || !window.resumeTemplates) return '';
      const clean = window.resumeTemplates.sanitizeInlineHtml(el.innerHTML);
      return /<(?:strong|em|u)>/.test(clean) ? clean : '';
    };
    const name = doc.querySelector('.classic-name, .candidate-name, h1');
    if (name && text(name)) this.resumeData.name = text(name);
    const summary = doc.querySelector('.classic-summary-text, .summary-text, .profile-summary');
    if (summary) {
      this.resumeData.summary = text(summary);
      const summaryHtml = richHtml(summary);
      if (summaryHtml) this.resumeData.summaryHtml = summaryHtml; else delete this.resumeData.summaryHtml;
    }
    const skillRows = doc.querySelectorAll('.classic-skill-row');
    if (skillRows.length) {
      const skills = {};
      skillRows.forEach(row => {
        const raw = text(row);
        const idx = raw.indexOf(':');
        const cat = idx > 0 ? raw.slice(0, idx).trim() : 'Technical Skills';
        const vals = (idx > 0 ? raw.slice(idx + 1) : raw).split(',').map(v => v.trim()).filter(Boolean);
        if (vals.length) skills[cat] = vals;
      });
      if (Object.keys(skills).length) this.resumeData.skills = skills;
    }
    doc.querySelectorAll('section').forEach(section => {
      const heading = text(section.querySelector('h2, .classic-section-title, .section-title')).toUpperCase();
      const items = section.querySelectorAll('.classic-exp-item, .exp-item, .proj-item');
      if (!items.length) return;
      const parsed = Array.from(items).map(item => ({
        title: text(item.querySelector('.classic-exp-title, .proj-name, .exp-role, .exp-title')),
        company: text(item.querySelector('.classic-exp-company, .exp-company')).replace(/^@\s*/, ''),
        role: text(item.querySelector('.proj-role')).replace(/^[•·\s]+/, ''),
        tech: text(item.querySelector('.proj-tech-list')),
        period: text(item.querySelector('.classic-proj-period, .proj-period, .classic-exp-period, .exp-period, .exp-date')),
        bulletEls: Array.from(item.querySelectorAll('li')).filter(li => text(li)),
        bullets: Array.from(item.querySelectorAll('li')).map(li => text(li)).filter(Boolean)
      })).filter(x => x.title || x.company || x.bullets.length);
      if (heading.includes('EXPERIENCE') && parsed.length) {
        this.resumeData.experience = parsed.map((x, i) => {
          const prev = this.resumeData.experience?.[i] || {};
          const company = prev.company && x.company.startsWith(prev.company) ? prev.company : x.company;
          return { ...prev, title: x.title || prev.title, company: company || prev.company, period: x.period || prev.period, bullets: x.bullets, bulletsHtml: x.bulletEls.map(li => richHtml(li)) };
        });
      }
      if (heading.includes('PROJECT') && parsed.length) {
        this.resumeData.projects = parsed.map((x, i) => {
          const prev = this.resumeData.projects?.[i] || {};
          // Classic row is "role • tech"; generic templates split them.
          const [rowRole, ...rowTech] = (x.company || '').split('•').map(s => s.trim());
          return {
            ...prev,
            name: x.title,
            role: x.role || rowRole || '',
            tech: x.tech || rowTech.join(', ') || prev.tech || '',
            period: x.period || prev.period || '',
            bullets: x.bullets,
            bulletsHtml: x.bulletEls.map(li => richHtml(li))
          };
        });
      }
      if (heading.includes('CERTIFICATION')) {
        const certs = Array.from(section.querySelectorAll('li, .classic-cert-row')).map(el => text(el)).filter(Boolean);
        if (certs.length) this.resumeData.certifications = certs;
      }
      if (heading.includes('EDUCATION')) {
        const rows = Array.from(section.querySelectorAll('.classic-edu-row, .edu-item, li')).filter(el => text(el));
        if (rows.length) this.resumeData.education = rows.map((rowEl, i) => {
          const prev = this.resumeData.education?.[i] || {};
          const degree = text(rowEl.querySelector('.edu-degree'));
          if (degree) {
            const inst = text(rowEl.querySelector('.edu-inst'));
            const [institution, ...loc] = inst.split('•').map(v => v.trim());
            return { ...prev, degree, institution: institution || prev.institution, location: loc.join(' • ') || prev.location, year: text(rowEl.querySelector('.edu-year')) || prev.year };
          }
          const row = text(rowEl);
          const composed = [prev.degree, prev.institution, prev.location, prev.year].filter(Boolean).join(' ');
          if (prev.degree && row.replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase() === composed.replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase()) return prev;
          const parts = row.split(/\s+[–—-]\s+|\s+•\s+/).map(v => v.trim()).filter(Boolean);
          return { ...prev, degree: parts[0] || prev.degree, institution: parts[1] || prev.institution, location: parts[2] || prev.location, year: parts[3] || prev.year };
        });
      }
    });
    const status = document.getElementById('inline-edit-status');
    if (status && this.inlineEditing) status.textContent = 'Saved ✓';
    this._inlineDirty = false;
    this.updatePageFitMeter();
  }

  bindInlineEditing() {
    const btn = document.getElementById('btn-inline-edit');
    if (btn && !btn.dataset.bound) {
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => this.setInlineEditing(!this.inlineEditing));
    }
    document.querySelectorAll('#inline-format-bar [data-format]').forEach(button => {
      if (button.dataset.bound) return;
      button.dataset.bound = '1';
      button.addEventListener('mousedown', e => e.preventDefault());
      button.addEventListener('click', () => {
        document.execCommand(button.getAttribute('data-format'), false, null);
        this._inlineDirty = true;
        this.syncInlineEdits(true);
      });
    });
    const download = document.getElementById('btn-inline-download');
    if (download && !download.dataset.bound) {
      download.dataset.bound = '1';
      download.addEventListener('click', () => this.printResume());
    }
    const canvas = document.getElementById('resume-canvas-body');
    if (canvas && !canvas.dataset.inlineBound) {
      canvas.dataset.inlineBound = '1';
      let timer = null;
      canvas.addEventListener('input', () => {
        if (!this.inlineEditing) return;
        this._inlineDirty = true;
        const status = document.getElementById('inline-edit-status');
        if (status) status.textContent = 'Saving…';
        clearTimeout(timer);
        timer = setTimeout(() => this.syncInlineEdits(), 350);
      });
      canvas.addEventListener('paste', e => {
        if (!this.inlineEditing) return;
        e.preventDefault();
        document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text'));
      });
    }
  }

  /* ----------------- CORRECTION CHATBOT ----------------- */
  initChatCorrections() {
    const fab = document.getElementById('btn-chat-corrections');
    const panel = document.getElementById('chat-corrections-panel');
    const closeBtn = document.getElementById('btn-chat-close');
    const input = document.getElementById('chat-input');
    const sendBtn = document.getElementById('btn-chat-send');
    const chips = document.getElementById('chat-chips');
    if (!fab || !panel || !input || !sendBtn || fab.dataset.bound) return;
    fab.dataset.bound = '1';
    this._chatUndoStack = [];
    this._chatHistory = [];
    this._chatContext = {};
    this._chatPendingMessage = null;
    this._chatBusy = false;

    const setOpen = open => {
      panel.hidden = !open;
      fab.setAttribute('aria-expanded', String(open));
      if (open) input.focus();
      else fab.focus();
    };
    fab.addEventListener('click', () => setOpen(panel.hidden));
    if (closeBtn) closeBtn.addEventListener('click', () => setOpen(false));
    panel.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
    });
    sendBtn.addEventListener('click', () => this.sendChatCorrection());
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); this.sendChatCorrection(); }
    });

    if (chips && !chips.childElementCount) {
      const examples = [
        'my location is Bengaluru, India',
        'add country code +91',
        'add skill dbt and remove Excel from skills',
        'which companies are listed?',
        'remove duplicates',
        'help',
        'undo'
      ];
      examples.forEach(text => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chat-chip';
        chip.textContent = text;
        chip.addEventListener('click', () => {
          input.value = text;
          this.sendChatCorrection();
        });
        chips.appendChild(chip);
      });
    }

    this.appendChatMessage('bot',
      'Hi! If the parsed resume differs from your real one, tell me what to change — type like you talk, typos are fine. ' +
      'Clear fixes happen instantly in your browser. For free-form instructions I can use Gemini AI, only if you enable it.\n' +
      'Try: "my location is Bengaluru, India", "add country code +91", or type "help".');
  }

  appendChatMessage(who, text) {
    const box = document.getElementById('chat-messages');
    if (!box) return null;
    const msg = document.createElement('div');
    msg.className = `chat-msg chat-msg-${who === 'user' ? 'user' : 'bot'}`;
    msg.textContent = text;
    box.appendChild(msg);
    box.scrollTop = box.scrollHeight;
    return msg;
  }

  recordChatTurn(role, content) {
    if (!Array.isArray(this._chatHistory)) this._chatHistory = [];
    this._chatHistory.push({ role, content: String(content || '').slice(0, 2000) });
    if (this._chatHistory.length > 24) this._chatHistory = this._chatHistory.slice(-24);
  }

  botChatReply(text) {
    this.appendChatMessage('bot', text);
    this.recordChatTurn('assistant', text);
  }

  refreshAfterChatChange() {
    this.populateEditor();
    this.runATSAnalysis();
    this.renderResumePreview();
    this.updateProfileStatusUI();
    this.saveSession();
  }

  pushChatUndoSnapshot() {
    if (!Array.isArray(this._chatUndoStack)) this._chatUndoStack = [];
    this._chatUndoStack.push(JSON.parse(JSON.stringify(this.resumeData)));
    if (this._chatUndoStack.length > 20) this._chatUndoStack.shift();
  }

  showChatConsentPrompt(message) {
    this._chatPendingMessage = message;
    const box = document.getElementById('chat-messages');
    this.botChatReply(
      'That one needs a bit more understanding than my local fixes. ' +
      'With Gemini AI enabled I can handle free-form instructions like that — it sends your resume and this message to Google. ' +
      'Local fixes never leave your browser.');
    if (!box) return;
    const wrap = document.createElement('div');
    wrap.className = 'chat-consent-actions';
    const enableBtn = document.createElement('button');
    enableBtn.type = 'button';
    enableBtn.className = 'chat-enable-ai';
    enableBtn.id = 'btn-chat-enable-ai';
    enableBtn.textContent = 'Enable Gemini AI and retry';
    enableBtn.addEventListener('click', () => {
      const pending = this._chatPendingMessage;
      this._chatPendingMessage = null;
      wrap.remove();
      this.setAiEnabled(true);
      this.botChatReply('Gemini AI is on — you can turn it off anytime with the AI toggle. Retrying your message…');
      if (pending) this.runChatAiFallback(pending);
    });
    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'chat-chip';
    skipBtn.textContent = 'Keep it local';
    skipBtn.addEventListener('click', () => {
      this._chatPendingMessage = null;
      wrap.remove();
      this.botChatReply('No problem — staying local. Try rephrasing, or type "help" for examples I handle instantly.');
    });
    wrap.appendChild(enableBtn);
    wrap.appendChild(skipBtn);
    box.appendChild(wrap);
    box.scrollTop = box.scrollHeight;
  }

  async runChatAiFallback(message) {
    if (this._chatBusy) return;
    if (!this.isAiEnabled()) { this.showChatConsentPrompt(message); return; }
    if (!window.resumeParser || typeof window.resumeParser.chatWithAI !== 'function' ||
        !window.ResuCraftChat || typeof window.ResuCraftChat.applyOperations !== 'function') {
      this.botChatReply('AI chat is not available right now, so nothing changed. Local fixes still work — type "help".');
      return;
    }
    this._chatBusy = true;
    const typing = this.appendChatMessage('bot', 'Thinking…');
    if (typing) typing.classList.add('chat-typing');
    try {
      const ai = await window.resumeParser.chatWithAI(
        message, this.resumeData, this._chatHistory || [], this._chatContext || {});
      if (typing) typing.remove();
      if (ai.question && (!ai.operations || !ai.operations.length)) {
        this.botChatReply(ai.question);
        return;
      }
      if (ai.operations && ai.operations.length) {
        const applied = window.ResuCraftChat.applyOperations(this.resumeData, ai.operations);
        if (!applied.ok) {
          this.botChatReply(applied.reply || 'I could not apply that safely, so nothing changed.');
          return;
        }
        if (applied.changed) {
          this.pushChatUndoSnapshot();
          this.resumeData = applied.data;
          this.refreshAfterChatChange();
        }
        this.botChatReply(ai.reply || applied.reply || 'Done.');
        return;
      }
      this.botChatReply(ai.reply || 'I could not work that out — try telling me the field and the correct value, e.g. "my title is Senior Data Analyst".');
    } catch (err) {
      if (typing) typing.remove();
      if (err && err.code === 'AI_CONSENT_REQUIRED') {
        this.showChatConsentPrompt(message);
        return;
      }
      this.botChatReply('Gemini could not be reached just now, so nothing changed. Local fixes still work instantly — or try that message again in a moment.');
    } finally {
      this._chatBusy = false;
      const input = document.getElementById('chat-input');
      if (input) input.focus();
    }
  }

  sendChatCorrection() {
    const input = document.getElementById('chat-input');
    if (!input) return;
    const message = input.value.trim();
    if (!message) return;
    input.value = '';
    this.appendChatMessage('user', message);
    this.recordChatTurn('user', message);

    if (!window.ResuCraftChat || typeof window.ResuCraftChat.applyCommand !== 'function') {
      this.botChatReply('The correction chat failed to load. Please hard-refresh the page and try again.');
      return;
    }
    if (this.inlineEditing) this.syncInlineEdits();
    if (!Array.isArray(this._chatUndoStack)) this._chatUndoStack = [];
    if (!this._chatContext) this._chatContext = {};

    const result = window.ResuCraftChat.applyCommand(this.resumeData, message, this._chatContext);
    if (result.context) this._chatContext = result.context;

    if (result.intent === 'undo') {
      const snapshot = this._chatUndoStack.pop();
      if (!snapshot) {
        this.botChatReply('Nothing to undo yet — make a chat correction first.');
        return;
      }
      this.resumeData = snapshot;
      this.refreshAfterChatChange();
      this.botChatReply('Done — undid the last chat change.');
      input.focus();
      return;
    }

    if (result.unknown) {
      if (this.isAiEnabled()) this.runChatAiFallback(message);
      else this.showChatConsentPrompt(message);
      input.focus();
      return;
    }

    if (result.changed) {
      this.pushChatUndoSnapshot();
      this.resumeData = result.data;
      this.refreshAfterChatChange();
    }
    this.botChatReply(result.reply);
    input.focus();
  }

  printResume() {
    this.syncInlineEdits();
    const originalTitle = document.title;
    const cleanName = (this.resumeData && this.resumeData.name) ? this.resumeData.name.replace(/\s+/g, '_') : 'Resume';
    document.title = `${cleanName}_Resume`;

    this.showToast('Opening Print dialog. Tip: Ensure "Headers and Footers" is unchecked in print settings for a clean PDF.', 'info');
    setTimeout(() => {
      window.print();
      setTimeout(() => {
        document.title = originalTitle;
      }, 1000);
    }, 150);
  }

  copyAtsPlaintext() {
    let plain = `${this.resumeData.name}\n${this.resumeData.targetTitle}\n`;
    plain += `Contact: ${[this.resumeData.email, this.resumeData.phone, this.resumeData.location, this.resumeData.linkedin].filter(Boolean).join(' | ')}\n\n`;

    if (this.resumeData.summary) {
      plain += `PROFESSIONAL SUMMARY\n${this.resumeData.summary}\n\n`;
    }

    if (this.resumeData.skills) {
      plain += `SKILLS\n`;
      if (Array.isArray(this.resumeData.skills)) {
        plain += this.resumeData.skills.join(', ') + '\n\n';
      } else {
        Object.entries(this.resumeData.skills).forEach(([cat, list]) => {
          plain += `${cat}: ${Array.isArray(list) ? list.join(', ') : list}\n`;
        });
        plain += '\n';
      }
    }

    if (this.resumeData.experience) {
      plain += `EXPERIENCE\n`;
      this.resumeData.experience.forEach(exp => {
        plain += `${exp.title} - ${exp.company} (${exp.period})\n`;
        if (exp.bullets) {
          exp.bullets.forEach(b => plain += `• ${b}\n`);
        }
        plain += '\n';
      });
    }

    if (this.resumeData.projects && this.resumeData.projects.length > 0) {
      plain += `PROJECTS\n`;
      this.resumeData.projects.forEach(p => {
        plain += `${p.name}${p.period ? ` (${p.period})` : ''}${p.role ? ` - ${p.role}` : ''}${p.tech ? ` (${p.tech})` : ''}${p.link ? ` - ${p.link}` : ''}\n`;
        if (p.bullets) {
          p.bullets.forEach(b => plain += `• ${b}\n`);
        }
        plain += '\n';
      });
    }

    if (this.resumeData.certifications && this.resumeData.certifications.length > 0) {
      plain += `CERTIFICATIONS\n`;
      this.resumeData.certifications.forEach(c => plain += `• ${c}\n`);
      plain += '\n';
    }

    if (this.resumeData.education && this.resumeData.education.length > 0) {
      plain += `EDUCATION\n`;
      this.resumeData.education.forEach(edu => {
        plain += `${edu.degree || ''}${edu.institution ? ` - ${edu.institution}` : ''}${edu.location ? ` (${edu.location})` : ''}${edu.year ? ` | ${edu.year}` : ''}\n`;
      });
      plain += '\n';
    }

    navigator.clipboard.writeText(plain).then(() => {
      this.showToast('Copied ATS-clean plain text to clipboard!');
    }).catch(err => {
      console.error(err);
      this.showToast('Failed to copy text', 'error');
    });
  }

  exportJson() {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(this.resumeData, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `${this.resumeData.name.replace(/\s+/g, '_')}_resume_profile.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    this.showToast('Exported profile to JSON');
  }

  importJson(e) {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 2_000_000) {
      this.showToast('Resume JSON is too large (maximum 2 MB).', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const rawParsed = JSON.parse(event.target.result);
        const parsed = window.resumeParser && typeof window.resumeParser.normalizeGeminiOutput === 'function'
          ? window.resumeParser.normalizeGeminiOutput(rawParsed)
          : rawParsed;
        if (parsed && typeof parsed.name === 'string' && parsed.name && (Array.isArray(parsed.experience) || parsed.skills)) {
          this.resumeData = parsed;
          this.isCustomResume = true;
          this.hasUserLoadedResume = true;
          this.currentProfileId = 'custom';
          this.populateEditor();
          this.runATSAnalysis();
          this.renderResumePreview();
          this.resetCanvasScroll();
          this.updateProfileStatusUI();
          this.showToast('Successfully imported resume profile!', 'success');
          this.saveSession();
        } else {
          this.showToast('Invalid resume JSON format', 'error');
        }
      } catch (err) {
        this.showToast('Error parsing JSON file', 'error');
      }
    };
    reader.readAsText(file);
  }

  resetCanvasScroll() {
    const scrollContainer = document.getElementById('canvas-scroll-container');
    if (scrollContainer && window.innerWidth > 992) {
      scrollContainer.scrollTop = 0;
    } else {
      window.scrollTo(0, 0);
    }
  }

  setZoom(level) {
    if (window.innerWidth <= 992) {
      // Zoom is automatically scaled to fit viewport on mobile
      return;
    }
    this.zoomLevel = Math.max(50, Math.min(150, level));
    const label = document.getElementById('zoom-level-label');
    if (label) label.innerText = `${this.zoomLevel}%`;

    const canvas = document.getElementById('resume-canvas-body');
    if (canvas) {
      canvas.style.transform = `scale(${this.zoomLevel / 100})`;
      canvas.style.transformOrigin = 'top center';
    }
  }

  updateMobileCanvasScale() {
    const wrapper = document.getElementById('resume-scale-wrapper');
    const canvas = document.getElementById('resume-canvas-body');
    const doc = canvas ? canvas.querySelector('.resume-document') : null;
    if (!canvas || !doc) return;

    if (window.innerWidth <= 992) {
      // Defer measurement if currently in editor view
      const mainContainer = document.getElementById('main-studio-container');
      if (mainContainer && mainContainer.classList.contains('mobile-mode-editor')) {
        return;
      }

      // Reset layout styles to get accurate natural dimensions
      canvas.style.position = 'static';
      canvas.style.transform = 'none';
      canvas.style.width = '794px';
      canvas.style.height = 'auto';
      doc.style.height = 'auto';
      doc.style.minHeight = '1122px';

      // Measure children to get true content bottom
      let contentBottom = 0;
      if (doc.children && doc.children.length > 0) {
        Array.from(doc.children).forEach(child => {
          const b = child.offsetTop + child.offsetHeight;
          if (b > contentBottom) contentBottom = b;
        });
      }

      const unscaledWidth = 794;
      const naturalHeight = Math.ceil(Math.max(doc.scrollHeight, doc.offsetHeight, contentBottom + 30, 1122));
      const availWidth = Math.max(280, window.innerWidth - 20);
      const scale = Math.min(1, availWidth / unscaledWidth);
      const scaledWidth = Math.round(unscaledWidth * scale);
      const scaledHeight = Math.round(naturalHeight * scale);

      if (wrapper) {
        wrapper.style.width = `${scaledWidth}px`;
        wrapper.style.height = `${scaledHeight + 40}px`;
        wrapper.style.margin = '0 auto';
        wrapper.style.position = 'relative';
        wrapper.style.overflow = 'visible';
        wrapper.style.backgroundColor = '#ffffff';
      }

      canvas.style.position = 'absolute';
      canvas.style.top = '0';
      canvas.style.left = '0';
      canvas.style.width = `${unscaledWidth}px`;
      canvas.style.height = `${naturalHeight}px`;
      canvas.style.transformOrigin = 'top left';
      canvas.style.transform = `scale(${scale})`;
      canvas.style.margin = '0';
      canvas.style.backgroundColor = '#ffffff';

      doc.style.minHeight = `${naturalHeight}px`;
      doc.style.height = `${naturalHeight}px`;
      doc.style.backgroundColor = '#ffffff';

      const label = document.getElementById('zoom-level-label');
      if (label) label.innerText = `${Math.round(scale * 100)}%`;
    } else {
      if (wrapper) {
        wrapper.style.width = 'auto';
        wrapper.style.height = 'auto';
        wrapper.style.margin = '0 auto';
        wrapper.style.position = 'static';
      }
      canvas.style.position = 'static';
      canvas.style.transformOrigin = 'top center';
      canvas.style.transform = `scale(${this.zoomLevel / 100})`;
      canvas.style.width = '100%';
      canvas.style.height = 'auto';
      canvas.style.margin = '0 auto';

      const label = document.getElementById('zoom-level-label');
      if (label) label.innerText = `${this.zoomLevel}%`;
    }
  }

  updateAccordionBadges() {
    const expBadge = document.getElementById('badge-count-exp');
    if (expBadge) {
      const count = this.resumeData.experience ? this.resumeData.experience.length : 0;
      expBadge.innerText = `${count} ${count === 1 ? 'Role' : 'Roles'}`;
    }

    const skillsBadge = document.getElementById('badge-count-skills');
    if (skillsBadge) {
      let count = 0;
      if (this.resumeData.skills) {
        if (Array.isArray(this.resumeData.skills)) count = this.resumeData.skills.length;
        else count = Object.keys(this.resumeData.skills).length;
      }
      skillsBadge.innerText = `${count} ${count === 1 ? 'Category' : 'Categories'}`;
    }

    const projBadge = document.getElementById('badge-count-projects');
    if (projBadge) {
      const count = this.resumeData.projects ? this.resumeData.projects.length : 0;
      projBadge.innerText = `${count} ${count === 1 ? 'Project' : 'Projects'}`;
    }

    const eduBadge = document.getElementById('badge-count-edu');
    if (eduBadge) {
      const count = this.resumeData.education ? this.resumeData.education.length : 0;
      eduBadge.innerText = `${count} ${count === 1 ? 'Degree' : 'Degrees'}`;
    }

    const certsBadge = document.getElementById('badge-count-certs');
    if (certsBadge) {
      const count = this.resumeData.certifications ? this.resumeData.certifications.length : 0;
      certsBadge.innerText = `${count} ${count === 1 ? 'Cert' : 'Certs'}`;
    }
  }

  renderKeywordSuggestions() {
    const container = document.getElementById('tailor-keyword-suggestions');
    if (!container) return;

    let keywords = [];
    if (this.atsResult && this.atsResult.missingKeywords && this.atsResult.missingKeywords.length > 0) {
      keywords = this.atsResult.missingKeywords.slice(0, 8);
    } else if (this.atsResult && this.atsResult.foundKeywords && this.atsResult.foundKeywords.length > 0) {
      keywords = this.atsResult.foundKeywords.slice(0, 8);
    }

    if (keywords.length === 0) {
      container.innerHTML = '<span style="font-size: 11px; color: var(--text-dim);">No target suggestions yet. Paste a JD in Tab 1 to see instant term chips.</span>';
      return;
    }

    container.innerHTML = `
      <span style="font-size: 11px; color: var(--text-dim); width: 100%; margin-bottom: 2px;">Click chips to weave into target terms:</span>
      ${keywords.map(k => `
        <button type="button" class="kw-suggestion-chip" data-term="${this.escapeHtml(k.term || k)}">
          + ${this.escapeHtml(k.term || k)}
        </button>
      `).join('')}
    `;

    container.querySelectorAll('.kw-suggestion-chip').forEach(chip => {
      chip.addEventListener('click', (e) => {
        const term = e.currentTarget.getAttribute('data-term');
        const input = document.getElementById('tailor-target-keyword');
        if (input) {
          const current = input.value.trim();
          input.value = current ? `${current}, ${term}` : term;
          this.showToast(`Appended "${term}" to target terms!`);
        }
      });
    });
  }

  showToast(message, type = 'success', canUndo = false) {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      document.body.appendChild(container);
    }
    // Clear previous toasts on mobile so they don't stack and block the viewport
    if (window.innerWidth <= 992) {
      container.innerHTML = '';
    }

    const toast = document.createElement('div');
    const safeType = ['success', 'info', 'error', 'warning'].includes(type) ? type : 'info';
    toast.className = `toast toast-${safeType}`;
    toast.innerHTML = `
      <span>${this.escapeHtml(message)}</span>
      ${canUndo && this.lastReplacedBullet ? `<button id="toast-undo-btn" class="btn-micro" style="margin-left: 8px; font-weight: 700; color: #38bdf8; border-color: rgba(56,189,248,0.4);">↺ Undo</button>` : ''}
    `;

    container.appendChild(toast);

    const undoBtn = toast.querySelector('#toast-undo-btn');
    if (undoBtn) {
      undoBtn.addEventListener('click', () => {
        this.undoLastBulletReplace();
        toast.remove();
      });
    }

    setTimeout(() => {
      toast.classList.add('fade-out');
      setTimeout(() => toast.remove(), 400);
    }, canUndo ? 6000 : 3200);
  }

  updateProfileStatusUI() {
    const isCustom = this.currentProfileId === 'custom';
    const isBlank = this.currentProfileId === 'blank';
    const candidateName = this.resumeData && this.resumeData.name ? this.resumeData.name : (isBlank ? 'Blank Slate' : 'Sample Candidate');

    // 1. Update Canvas Profile Bar directly above Resume Paper
    const canvasBar = document.getElementById('canvas-profile-bar');
    if (canvasBar) {
      if (isCustom) {
        canvasBar.className = 'canvas-profile-bar user-mode';
        canvasBar.innerHTML = `
          <div class="cpb-identity">
            <span class="cpb-dot-live" title="Active private session"></span>
            <div class="cpb-text">
              <span class="cpb-tag cpb-tag-user">Active Resume</span>
              <span>Candidate: <strong>${this.escapeHtml(candidateName)}</strong> (Private)</span>
            </div>
          </div>
          <div class="cpb-actions">
            <button id="btn-cpb-change" class="btn-cpb-secondary" title="Upload a different resume">
              <span>Replace / Upload New</span>
            </button>
            <button id="btn-cpb-edit" class="btn-cpb-secondary" title="Edit your info in editor">
              <span>Edit Info</span>
            </button>
            <button id="btn-cpb-sample" class="btn-cpb-secondary" title="View sample demo profile">
              <span>View Sample</span>
            </button>
          </div>
        `;
        const changeBtn = canvasBar.querySelector('#btn-cpb-change');
        if (changeBtn) changeBtn.addEventListener('click', () => this.openResumeImporter());
        const editBtn = canvasBar.querySelector('#btn-cpb-edit');
        if (editBtn) editBtn.addEventListener('click', () => this.switchTab('content-editor'));
        const sampleBtn = canvasBar.querySelector('#btn-cpb-sample');
        if (sampleBtn) sampleBtn.addEventListener('click', () => this.loadSampleProfile('vishal_aradhya'));
      } else if (isBlank) {
        canvasBar.className = 'canvas-profile-bar user-mode';
        canvasBar.innerHTML = `
          <div class="cpb-identity">
            <span class="cpb-dot-live"></span>
            <div class="cpb-text">
              <span class="cpb-tag cpb-tag-user">Blank Resume</span>
              <span>Fill in your details in the Content Editor</span>
            </div>
          </div>
          <div class="cpb-actions">
            <button id="btn-cpb-upload" class="btn-cpb-primary" title="Upload existing PDF/Word">
              <span>Upload Resume</span>
            </button>
            <button id="btn-cpb-sample" class="btn-cpb-secondary" title="Explore sample demo profile">
              <span>View Sample</span>
            </button>
          </div>
        `;
        const uploadBtn = canvasBar.querySelector('#btn-cpb-upload');
        if (uploadBtn) uploadBtn.addEventListener('click', () => this.openResumeImporter());
        const sampleBtn = canvasBar.querySelector('#btn-cpb-sample');
        if (sampleBtn) sampleBtn.addEventListener('click', () => this.loadSampleProfile('vishal_aradhya'));
      } else {
        // Demo profile
        canvasBar.className = 'canvas-profile-bar demo-mode';
        canvasBar.innerHTML = `
          <div class="cpb-identity">
            <span class="cpb-dot-demo"></span>
            <div class="cpb-text">
              <span class="cpb-tag cpb-tag-demo">Viewing Sample</span>
              <span>Viewing sample candidate: <strong>${this.escapeHtml(candidateName)}</strong></span>
            </div>
          </div>
          <div class="cpb-actions">
            <button id="btn-cpb-upload" class="btn-cpb-primary" title="Upload your PDF/Word to tailor your own resume">
              <span>Upload My Resume</span>
            </button>
            <button id="btn-cpb-blank" class="btn-cpb-secondary" title="Start with a blank clean resume">
              <span>Start Blank</span>
            </button>
          </div>
        `;
        const uploadBtn = canvasBar.querySelector('#btn-cpb-upload');
        if (uploadBtn) uploadBtn.addEventListener('click', () => this.openResumeImporter());
        const blankBtn = canvasBar.querySelector('#btn-cpb-blank');
        if (blankBtn) blankBtn.addEventListener('click', () => this.loadSampleProfile('blank'));
      }
    }

    // 2. Update Header Button Text
    const headerBtnText = document.getElementById('btn-header-import-text');
    if (headerBtnText) {
      headerBtnText.innerText = isCustom ? 'Change Resume' : 'Use My Resume';
    }

    // 3. Update Dropdown Options
    const select = document.getElementById('sample-profile-select');
    if (select) {
      let customOpt = select.querySelector('option[value="custom"]');
      if (isCustom) {
        if (!customOpt) {
          customOpt = document.createElement('option');
          customOpt.value = 'custom';
          select.insertBefore(customOpt, select.firstChild);
        }
        customOpt.disabled = false;
        customOpt.hidden = false;
        customOpt.innerText = `⭐ YOUR RESUME: ${candidateName} (Active)`;
        select.value = 'custom';
      } else {
        if (customOpt) customOpt.innerText = `⭐ Your Resume: ${this.resumeData && this.resumeData.name ? this.resumeData.name : 'Saved'}`;
        select.value = this.currentProfileId;
      }
    }

    // 4. Update Content Editor Banner
    const ribBadge = document.querySelector('.resume-import-banner .rib-badge');
    const ribTitle = document.querySelector('.resume-import-banner h4');
    const ribDesc = document.querySelector('.resume-import-banner p');
    const ribImportBtn = document.getElementById('btn-banner-import-resume');
    if (ribBadge && ribTitle && ribDesc) {
      if (isCustom) {
        ribBadge.className = 'rib-badge';
        ribBadge.style.background = '#E8F5E9';
        ribBadge.style.color = '#1B5E20';
        ribBadge.style.border = '1px solid #C8E6C9';
        ribBadge.innerText = 'Active Resume';
        ribTitle.innerText = `Editing: ${candidateName}`;
        ribDesc.innerText = 'All fields below are populated with your data. Changes reflect live on the preview canvas.';
        if (ribImportBtn) ribImportBtn.innerText = 'Replace / Re-upload';
      } else if (isBlank) {
        ribBadge.className = 'rib-badge';
        ribBadge.style.background = '#F1F5F9';
        ribBadge.style.color = '#475569';
        ribBadge.style.border = '1px solid #E2E8F0';
        ribBadge.innerText = 'Blank Template';
        ribTitle.innerText = 'Blank Resume Ready';
        ribDesc.innerText = 'Fill in your details below or upload your existing resume to auto-fill.';
        if (ribImportBtn) ribImportBtn.innerText = 'Upload / Paste Resume';
      } else {
        ribBadge.className = 'rib-badge';
        ribBadge.style.background = '#FEF3C7';
        ribBadge.style.color = '#92400E';
        ribBadge.style.border = '1px solid #FDE68A';
        ribBadge.innerText = 'Sample Profile';
        ribTitle.innerText = 'Want to tailor your own resume?';
        ribDesc.innerText = 'Upload your existing PDF / Word resume or paste text to auto-fill all form fields in 2 seconds.';
        if (ribImportBtn) ribImportBtn.innerText = 'Upload / Paste Resume';
      }
    }

    // 5. Update Stepper Step 1
    const cgBadgeResume = document.getElementById('cg-badge-resume');
    const cgDescResume = document.getElementById('cg-desc-resume');
    if (cgBadgeResume && cgDescResume) {
      if (isCustom) {
        cgBadgeResume.className = 'cg-step-badge user';
        cgBadgeResume.innerText = 'Your Resume';
        cgDescResume.innerText = candidateName;
      } else if (isBlank) {
        cgBadgeResume.className = 'cg-step-badge user';
        cgBadgeResume.innerText = 'Blank';
        cgDescResume.innerText = 'Building fresh';
      } else {
        cgBadgeResume.className = 'cg-step-badge demo';
        cgBadgeResume.innerText = 'Sample';
        cgDescResume.innerText = candidateName;
      }
    }

    // 6. Update Left Panel Active Resume Card
    const arcName = document.getElementById('arc-candidate-name');
    const arcMeta = document.getElementById('arc-candidate-meta');
    if (arcName && arcMeta) {
      arcName.innerText = candidateName;
      const expCount = this.resumeData && this.resumeData.experience ? this.resumeData.experience.length : 0;
      let skillCount = 0;
      if (this.resumeData && this.resumeData.skills) {
        if (Array.isArray(this.resumeData.skills)) skillCount = this.resumeData.skills.length;
        else Object.values(this.resumeData.skills).forEach(a => skillCount += (Array.isArray(a) ? a.length : 0));
      }
      const title = this.resumeData && this.resumeData.targetTitle ? this.resumeData.targetTitle : (isCustom ? 'Active Candidate' : 'Senior Business Analyst');
      arcMeta.innerText = `${title} • ${expCount} Roles • ${skillCount} Skills`;
    }
  }

  updateGuidedStepper() {
    // Step 2: Target Job status
    const hasJd = this.jdText && this.jdText.trim().length > 30;
    const cgBadgeJd = document.getElementById('cg-badge-jd');
    const cgDescJd = document.getElementById('cg-desc-jd');
    if (cgBadgeJd && cgDescJd) {
      if (hasJd) {
        const count = this.atsResult && this.atsResult.matchedKeywords ? this.atsResult.matchedKeywords.length : 0;
        cgBadgeJd.className = 'cg-step-badge ready';
        cgBadgeJd.innerText = 'Ready';
        cgDescJd.innerText = `${count} Keywords Matched`;
      } else {
        cgBadgeJd.className = 'cg-step-badge demo';
        cgBadgeJd.innerText = 'Waiting';
        cgDescJd.innerText = 'Paste target JD';
      }
    }

    // Step 3: Match & Tailor
    const cgBadgeTailor = document.getElementById('cg-badge-tailor');
    const cgDescTailor = document.getElementById('cg-desc-tailor');
    if (cgBadgeTailor && cgDescTailor) {
      if (this.atsResult && this.atsResult.overallScore !== undefined) {
        cgBadgeTailor.className = 'cg-step-badge match';
        cgBadgeTailor.innerText = `${this.atsResult.overallScore}% Match`;
        cgDescTailor.innerText = this.atsResult.overallScore >= 80 ? 'ATS Ready • Export' : 'Auto-Add Keywords';
      }
    }
  }

  initWelcomeOnboarding() {
    const welcomeModal = document.getElementById('modal-welcome-onboarding');
    const btnUpload = document.getElementById('btn-welcome-upload');
    const btnBlank = document.getElementById('btn-welcome-blank');
    const btnDemo = document.getElementById('btn-welcome-demo');
    const btnDismiss = document.getElementById('btn-welcome-dismiss');
    const btnHowItWorks = document.getElementById('btn-header-how-it-works');

    const openWelcome = () => {
      if (welcomeModal) welcomeModal.style.display = 'flex';
    };

    const closeWelcome = () => {
      if (welcomeModal) welcomeModal.style.display = 'none';
      try { localStorage.setItem('resucraft_onboarded_v1', 'true'); } catch (e) { }
    };

    if (btnUpload) {
      btnUpload.addEventListener('click', () => {
        closeWelcome();
        if (this.openResumeImporter) this.openResumeImporter();
      });
    }

    if (btnBlank) {
      btnBlank.addEventListener('click', () => {
        closeWelcome();
        this.loadSampleProfile('blank');
      });
    }

    if (btnDemo) {
      btnDemo.addEventListener('click', () => {
        closeWelcome();
        this.showToast('ℹ️ Exploring with sample profile. Click "Use My Resume" when ready!');
      });
    }

    if (btnDismiss) btnDismiss.addEventListener('click', closeWelcome);
    if (welcomeModal) {
      welcomeModal.addEventListener('click', (e) => {
        if (e.target === welcomeModal) closeWelcome();
      });
    }

    if (btnHowItWorks) {
      btnHowItWorks.addEventListener('click', openWelcome);
    }

    // Option A: 2-Box Scanner is self-explanatory, no popup modal needed on first visit
  }


  initAccessibility() {
    document.querySelectorAll('.modal-backdrop').forEach(modal => {
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      const title = modal.querySelector('h2, h3');
      if (title) modal.setAttribute('aria-label', title.textContent.trim());
    });
    document.addEventListener('keydown', (e) => {
      const visible = Array.from(document.querySelectorAll('.modal-backdrop')).filter(m => m.style.display !== 'none' && m.offsetParent !== null);
      const modal = visible[visible.length - 1];
      if (!modal) return;
      if (e.key === 'Escape') {
        modal.style.display = 'none';
        if (this._lastFocusedElement) this._lastFocusedElement.focus();
      }
      if (e.key === 'Tab') {
        const focusable = Array.from(modal.querySelectorAll('button, input, textarea, select, a[href], [tabindex]:not([tabindex="-1"])')).filter(el => !el.disabled && el.offsetParent !== null);
        if (!focusable.length) return;
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    document.querySelectorAll('.accordion-header').forEach(header => {
      header.setAttribute('role', 'button');
      header.setAttribute('tabindex', '0');
      const target = document.getElementById(header.getAttribute('data-target'));
      const sync = () => header.setAttribute('aria-expanded', target && target.classList.contains('open') ? 'true' : 'false');
      sync();
      header.addEventListener('click', () => setTimeout(sync, 0));
      header.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); header.click(); }
      });
    });
    document.querySelectorAll('.nav-tab, .modal-tab-btn').forEach(tab => {
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', tab.classList.contains('active') ? 'true' : 'false');
      tab.addEventListener('click', () => {
        tab.parentElement.querySelectorAll('[role="tab"]').forEach(t => t.setAttribute('aria-selected', t === tab ? 'true' : 'false'));
      });
    });
    document.querySelectorAll('.engine-radio-card').forEach(card => {
      card.setAttribute('role', 'radio');
      card.setAttribute('tabindex', '0');
      const sync = () => document.querySelectorAll('.engine-radio-card').forEach(c => c.setAttribute('aria-checked', c.classList.contains('active') ? 'true' : 'false'));
      sync();
      card.addEventListener('click', () => setTimeout(sync, 0));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); card.click(); }
      });
    });
  }

  openModal(modal) {
    if (!modal) return;
    this._lastFocusedElement = document.activeElement;
    modal.style.display = 'flex';
    const first = modal.querySelector('button, input, textarea, select, a[href]');
    if (first) first.focus();
  }

  bindTools() {
    const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    bind('btn-open-cover-letter', () => this.openCoverLetter());
    bind('btn-open-versions', () => this.openVersions());
    bind('btn-open-tracker', () => this.openTracker());
    bind('btn-open-interview', () => this.openInterviewPrep());
    bind('btn-export-docx', () => this.exportDocx());
    bind('btn-close-tools-modal', () => { document.getElementById('modal-tools').style.display = 'none'; });
    bind('btn-close-ai-diff', () => { document.getElementById('modal-ai-diff').style.display = 'none'; });
    bind('btn-cancel-ai-diff', () => { document.getElementById('modal-ai-diff').style.display = 'none'; });
    bind('btn-apply-ai-diff', () => this.applySelectedAITailoring());
  }

  openTools(title, subtitle, html) {
    document.getElementById('tools-modal-title').textContent = title;
    document.getElementById('tools-modal-subtitle').textContent = subtitle || '';
    document.getElementById('tools-modal-body').innerHTML = html;
    this.openModal(document.getElementById('modal-tools'));
  }

  downloadText(filename, text, type = 'text/plain') {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  openCoverLetter() {
    const letter = window.resumeEngine.generateCoverLetter(this.resumeData, this.jdText, this.atsResult);
    this.openTools('Cover Letter', 'Generated locally from your resume and job description. Edit before sending.', `
      <textarea id="cover-letter-text" class="form-textarea" rows="18" style="width:100%;">${this.escapeHtml(letter)}</textarea>
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;">
        <button type="button" class="btn btn-primary btn-sm" id="btn-copy-cover-letter">Copy Cover Letter</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-download-cover-letter">Download .txt</button>
      </div>`);
    document.getElementById('btn-copy-cover-letter').addEventListener('click', async () => {
      await navigator.clipboard.writeText(document.getElementById('cover-letter-text').value);
      this.showToast('Cover letter copied.', 'success');
    });
    document.getElementById('btn-download-cover-letter').addEventListener('click', () => {
      this.downloadText('cover-letter.txt', document.getElementById('cover-letter-text').value);
    });
  }

  readLocalList(key) {
    try { const value = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(value) ? value : []; } catch (e) { return []; }
  }

  writeLocalList(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { this.showToast('Local storage is full or unavailable.', 'error'); }
  }

  openVersions() {
    const versions = this.readLocalList('resucraft_versions');
    const rows = versions.length ? versions.map(v => `
      <div style="display:flex;justify-content:space-between;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid #E2E8F0;">
        <div><strong>${this.escapeHtml(v.name)}</strong><div style="font-size:12px;color:var(--text-muted);">${this.escapeHtml(new Date(v.createdAt).toLocaleString())}</div></div>
        <div style="display:flex;gap:6px;"><button type="button" class="btn btn-secondary btn-sm" data-load-version="${this.escapeHtml(v.id)}">Load</button><button type="button" class="btn btn-secondary btn-sm" data-delete-version="${this.escapeHtml(v.id)}">Delete</button></div>
      </div>`).join('') : '<p>No saved versions yet.</p>';
    const cloudUser = window.ResuCraftProduction && window.ResuCraftProduction.state && window.ResuCraftProduction.state.user;
    this.openTools('Saved Resume Versions', cloudUser ? 'Saved in this browser and synced to your account when cloud save is approved.' : 'Stored only in this browser. Erase Local Data removes them.', `
      <div style="display:flex;gap:8px;flex-wrap:wrap;"><input id="version-name" class="form-input" style="flex:1;min-width:220px;" placeholder="Version name, e.g. Data Analyst — Fintech"><button type="button" class="btn btn-primary btn-sm" id="btn-save-version">Save Current Version</button></div>
      <div style="margin-top:14px;">${rows}</div>`);
    document.getElementById('btn-save-version').addEventListener('click', () => {
      const name = document.getElementById('version-name').value.trim() || `${this.resumeData.name || 'Resume'} — ${new Date().toLocaleDateString()}`;
      const list = this.readLocalList('resucraft_versions');
      list.unshift({ id: String(Date.now()), name, createdAt: new Date().toISOString(), jdText: this.jdText || '', resumeData: JSON.parse(JSON.stringify(this.resumeData)) });
      this.writeLocalList('resucraft_versions', list.slice(0, 30));
      this.openVersions();
      this.showToast(cloudUser ? 'Resume version saved and queued for cloud sync.' : 'Resume version saved locally.', 'success');
    });
    document.querySelectorAll('[data-load-version]').forEach(btn => btn.addEventListener('click', () => {
      const version = this.readLocalList('resucraft_versions').find(v => v.id === btn.getAttribute('data-load-version'));
      if (!version) return;
      this._preTailorSnapshot = JSON.parse(JSON.stringify(this.resumeData));
      this.resumeData = JSON.parse(JSON.stringify(version.resumeData));
      this.isCustomResume = true;
      this.hasUserLoadedResume = true;
      this.currentProfileId = 'custom';
      this.jdText = version.jdText || this.jdText;
      const jd = document.getElementById('jd-input-text'); if (jd) jd.value = this.jdText;
      const scannerJd = document.getElementById('scanner-jd-input'); if (scannerJd) scannerJd.value = this.jdText;
      this.populateEditor(); this.runATSAnalysis(); this.renderResumePreview(); this.updateProfileStatusUI();
      document.getElementById('modal-tools').style.display = 'none';
      this.showToast(`Loaded version: ${version.name}`, 'success');
    }));
    document.querySelectorAll('[data-delete-version]').forEach(btn => btn.addEventListener('click', () => {
      this.writeLocalList('resucraft_versions', this.readLocalList('resucraft_versions').filter(v => v.id !== btn.getAttribute('data-delete-version')));
      this.openVersions();
    }));
  }

  openTracker() {
    const inferred = window.resumeEngine.extractRoleAndCompany(this.jdText);
    const apps = this.readLocalList('resucraft_applications');
    const rows = apps.length ? apps.map(app => `
      <div style="display:grid;grid-template-columns:1fr auto auto;gap:8px;align-items:center;padding:10px 0;border-bottom:1px solid #E2E8F0;">
        <div><strong>${this.escapeHtml(app.role)}</strong><div style="font-size:12px;color:var(--text-muted);">${this.escapeHtml(app.company)} · ${this.escapeHtml(app.date || '')}</div></div>
        <select class="form-select" data-app-status="${this.escapeHtml(app.id)}">${['Saved','Applied','Interview','Offer','Rejected'].map(status => `<option ${status === app.status ? 'selected' : ''}>${status}</option>`).join('')}</select>
        <button type="button" class="btn btn-secondary btn-sm" data-delete-app="${this.escapeHtml(app.id)}">Delete</button>
      </div>`).join('') : '<p>No applications tracked yet.</p>';
    const cloudUser = window.ResuCraftProduction && window.ResuCraftProduction.state && window.ResuCraftProduction.state.user;
    this.openTools('Application Tracker', cloudUser ? 'Saved in this browser and synced to your account when cloud save is approved.' : 'Stored only in this browser.', `
      <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;">
        <input id="tracker-role" class="form-input" placeholder="Role" value="${this.escapeHtml(inferred.role === 'the advertised role' ? '' : inferred.role)}">
        <input id="tracker-company" class="form-input" placeholder="Company" value="${this.escapeHtml(inferred.company === 'your organisation' ? '' : inferred.company)}">
        <button type="button" class="btn btn-primary btn-sm" id="btn-add-application">Add</button>
      </div><div style="margin-top:14px;">${rows}</div>`);
    document.getElementById('btn-add-application').addEventListener('click', () => {
      const role = document.getElementById('tracker-role').value.trim();
      const company = document.getElementById('tracker-company').value.trim();
      if (!role || !company) { this.showToast('Enter role and company.', 'error'); return; }
      const list = this.readLocalList('resucraft_applications');
      list.unshift({ id: String(Date.now()), role, company, status: 'Saved', date: new Date().toISOString().slice(0, 10) });
      this.writeLocalList('resucraft_applications', list.slice(0, 200));
      this.openTracker();
    });
    document.querySelectorAll('[data-app-status]').forEach(select => select.addEventListener('change', () => {
      const list = this.readLocalList('resucraft_applications');
      const app = list.find(a => a.id === select.getAttribute('data-app-status'));
      if (app) app.status = select.value;
      this.writeLocalList('resucraft_applications', list);
    }));
    document.querySelectorAll('[data-delete-app]').forEach(btn => btn.addEventListener('click', () => {
      this.writeLocalList('resucraft_applications', this.readLocalList('resucraft_applications').filter(a => a.id !== btn.getAttribute('data-delete-app')));
      this.openTracker();
    }));
  }

  openInterviewPrep() {
    const questions = window.resumeEngine.generateInterviewQuestions(this.resumeData, this.jdText, this.atsResult);
    this.openTools('Interview Preparation', 'Generated locally from your matched skills, gaps and experience.', `
      <ol style="padding-left:22px;line-height:1.7;">${questions.map(q => `<li>${this.escapeHtml(q)}</li>`).join('')}</ol>
      <button type="button" class="btn btn-primary btn-sm" id="btn-copy-interview" style="margin-top:14px;">Copy Questions</button>`);
    document.getElementById('btn-copy-interview').addEventListener('click', async () => {
      await navigator.clipboard.writeText(questions.map((q, i) => `${i + 1}. ${q}`).join('\n'));
      this.showToast('Interview questions copied.', 'success');
    });
  }

  showAITailoringPreview(plan, missing) {
    this._pendingAIPlan = plan;
    this._pendingAIMissing = missing;
    const items = [];
    (plan.skillsToAdd || []).forEach(skill => {
      const term = String(skill.term || '').trim();
      if (term) items.push({ id: `skill:${term.toLowerCase()}`, title: `Add skill: ${term}`, body: skill.targetCategory ? `Category: ${skill.targetCategory}` : '' });
    });
    (plan.bulletEdits || []).forEach(edit => {
      const exp = (this.resumeData.experience || [])[edit.expIdx] || {};
      const original = (exp.bullets || [])[edit.bIdx] || '';
      items.push({ id: `bullet:${edit.expIdx}:${edit.bIdx}`, title: `Rewrite bullet — ${exp.title || 'Experience'}${exp.company ? ` at ${exp.company}` : ''}`, body: `Before: ${original}\nAfter: ${edit.text || ''}` });
    });
    if (plan.summary) items.push({ id: 'summary', title: 'Replace professional summary', body: `Before: ${this.resumeData.summary || ''}\nAfter: ${plan.summary}` });
    const gapLow = new Set([...(plan.gaps || []), ...((plan.decisions || []).filter(d => d.status === 'unsupported').map(d => d.term))].filter(Boolean).map(g => String(g).toLowerCase()));
    const gaps = (missing || []).filter(k => gapLow.has(String(k.term || k).toLowerCase())).map(k => String(k.term || k));
    for (const g of gapLow) if (!gaps.some(x => x.toLowerCase() === g)) gaps.push(g);
    const body = document.getElementById('ai-diff-body');
    body.innerHTML = `
      ${items.length ? items.map(item => `
        <label style="display:block;padding:12px;border:1px solid #E2E8F0;border-radius:10px;margin-bottom:10px;cursor:pointer;">
          <span style="display:flex;gap:8px;align-items:flex-start;"><input type="checkbox" class="ai-diff-choice" value="${this.escapeHtml(item.id)}" checked><strong>${this.escapeHtml(item.title)}</strong></span>
          ${item.body ? `<span style="display:block;white-space:pre-wrap;margin:8px 0 0 24px;font-size:13px;line-height:1.5;color:var(--text-muted);">${this.escapeHtml(item.body)}</span>` : ''}
        </label>`).join('') : '<p>No truthful AI edits were proposed.</p>'}
      ${gaps.length ? `<div style="padding:12px;border-radius:10px;background:#FFFBEB;color:#92400E;">
        <strong>Not in your resume — no evidence found.</strong>
        <span style="display:block;font-size:13px;margin:6px 0 10px;">Tick a skill only if you genuinely have it or have used it — ticking is you claiming it, and it will be added to your Skills. Leave unticked anything you cannot defend in an interview.</span>
        ${gaps.map(g => `<label style="display:flex;gap:8px;align-items:flex-start;padding:6px 0;cursor:pointer;"><input type="checkbox" class="ai-diff-confirm-skill" value="${this.escapeHtml(g)}"><span>I genuinely have / have used <strong>${this.escapeHtml(g)}</strong></span></label>`).join('')}
        <label style="display:flex;gap:8px;align-items:flex-start;padding:10px 0 0;cursor:pointer;border-top:1px solid #FDE68A;margin-top:8px;"><input type="checkbox" class="ai-diff-upskilling" value="upskilling"><span>Add upskilling line for gaps — appends “Actively upskilling in ${this.escapeHtml(gaps.slice(0, 3).join(', '))}.” to your summary for skills you did not claim above.</span></label>
      </div>` : ''}
      <p style="font-size:12px;color:var(--text-muted);margin-top:12px;">Final validation still blocks invented metrics and named tools you have not claimed above.</p>`;
    this.openModal(document.getElementById('modal-ai-diff'));
  }

  applySelectedAITailoring() {
    if (!this._pendingAIPlan) return;
    const selected = new Set(Array.from(document.querySelectorAll('.ai-diff-choice:checked')).map(input => input.value));
    document.querySelectorAll('.ai-diff-confirm-skill:checked').forEach(input => selected.add(`confirm-skill:${String(input.value).toLowerCase()}`));
    if (document.querySelector('.ai-diff-upskilling:checked')) selected.add('upskilling');
    this._preTailorSnapshot = JSON.parse(JSON.stringify(this.resumeData));
    const applied = this.applyAITailoring(this._pendingAIPlan, this._pendingAIMissing || [], selected);
    this._pendingAIPlan = null;
    document.getElementById('modal-ai-diff').style.display = 'none';
    this.populateEditor(); this.runATSAnalysis(); this.renderResumePreview();
    const changed = applied.skillsAdded.length + applied.bulletsUpdated + (applied.summaryUpdated ? 1 : 0) + (applied.upskillingAdded ? 1 : 0);
    this.showToast(changed ? `Applied ${changed} selected change${changed === 1 ? '' : 's'}. Use Undo Changes to revert.` : 'No selected changes passed truthfulness validation.', changed ? 'success' : 'info');
  }

  exportDocx() {
    this.syncInlineEdits();
    const data = this.resumeData || {};
    const paragraphs = [];
    const add = (text, style = '') => { if (String(text || '').trim()) paragraphs.push({ text: String(text).trim(), style }); };
    add(data.name || 'Resume', 'Title');
    add(data.targetTitle, 'Heading1');
    add([data.email, data.phone, data.location, data.linkedin, data.github, data.portfolio].filter(Boolean).join(' | '));
    if (data.summary) { add('Summary', 'Heading1'); add(data.summary); }
    if (data.skills) {
      add('Skills', 'Heading1');
      if (Array.isArray(data.skills)) add(data.skills.join(', '));
      else Object.entries(data.skills).forEach(([category, list]) => add(`${category}: ${(list || []).join(', ')}`));
    }
    if ((data.experience || []).length) {
      add('Experience', 'Heading1');
      data.experience.forEach(exp => {
        add(`${exp.title || ''}${exp.company ? ` — ${exp.company}` : ''}${exp.period ? ` (${exp.period})` : ''}`, 'Heading2');
        (exp.bullets || []).forEach(bullet => add(`• ${bullet}`));
      });
    }
    if ((data.projects || []).length) {
      add('Projects', 'Heading1');
      data.projects.forEach(project => {
        add(`${project.name || ''}${project.period ? ` (${project.period})` : ''}`, 'Heading2');
        const meta = [project.role, project.tech, project.link].filter(Boolean).join(' • ');
        if (meta) add(meta);
        (project.bullets || []).forEach(bullet => add(`• ${bullet}`));
      });
    }
    if ((data.education || []).length) {
      add('Education', 'Heading1');
      data.education.forEach(edu => add([edu.degree, edu.institution, edu.location, edu.year].filter(Boolean).join(' — ')));
    }
    if ((data.certifications || []).length) {
      add('Certifications', 'Heading1');
      data.certifications.forEach(cert => add(`• ${typeof cert === 'object' ? [cert.name, cert.issuer, cert.year].filter(Boolean).join(' — ') : cert}`));
    }
    const xmlEscape = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs.map(p => `<w:p>${p.style ? `<w:pPr><w:pStyle w:val="${p.style}"/></w:pPr>` : ''}<w:r><w:t xml:space="preserve">${xmlEscape(p.text)}</w:t></w:r></w:p>`).join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr></w:body></w:document>`;
    const files = {
      '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      'word/document.xml': documentXml
    };
    const blob = this.createStoredZipBlob(files, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${String(data.name || 'Resume').replace(/[^A-Za-z0-9]+/g, '_')}_Resume.docx`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.showToast('DOCX downloaded.', 'success');
  }

  createStoredZipBlob(files, type) {
    const encoder = new TextEncoder();
    const chunks = [], central = [];
    let offset = 0;
    const crcTable = this._crcTable || (this._crcTable = Array.from({ length: 256 }, (_, n) => {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      return c >>> 0;
    }));
    const crc32 = (bytes) => {
      let crc = 0xFFFFFFFF;
      for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
      return (crc ^ 0xFFFFFFFF) >>> 0;
    };
    Object.entries(files).forEach(([name, content]) => {
      const nameBytes = encoder.encode(name);
      const data = encoder.encode(content);
      const crc = crc32(data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(8, 0, true);
      local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
      local.setUint16(26, nameBytes.length, true);
      chunks.push(new Uint8Array(local.buffer), nameBytes, data);
      const centralHeader = new DataView(new ArrayBuffer(46));
      centralHeader.setUint32(0, 0x02014b50, true); centralHeader.setUint16(4, 20, true); centralHeader.setUint16(6, 20, true);
      centralHeader.setUint32(16, crc, true); centralHeader.setUint32(20, data.length, true); centralHeader.setUint32(24, data.length, true);
      centralHeader.setUint16(28, nameBytes.length, true); centralHeader.setUint32(42, offset, true);
      central.push(new Uint8Array(centralHeader.buffer), nameBytes);
      offset += 30 + nameBytes.length + data.length;
    });
    const centralSize = central.reduce((sum, chunk) => sum + chunk.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, Object.keys(files).length, true); end.setUint16(10, Object.keys(files).length, true);
    end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
    return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type });
  }

  escapeHtml(str) {
    if (str === null || str === undefined) return '';
    if (typeof str === 'object') str = [str.name, str.issuer, str.year].filter(Boolean).join(' — ');
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}

// Launch application on DOM ready
document.addEventListener('DOMContentLoaded', () => {
  window.app = new ResuCraftApp();
});
