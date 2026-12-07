/* ==========================================================================
   SAKE.MY.ID — Command Hub, Offline Vector QR & Admin Shortlink Studio Client
   Developed by Muhammad Ma'mun, S.Sos
   ========================================================================== */
(function () {
  "use strict";

  const state = {
    authenticated: false,
    token: sessionStorage.getItem("sake_admin_token") || "",
    publicLinks: [],
    adminLinks: [],
    currentQr: { url: "", title: "", svg: "" }
  };

  const $ = (id) => document.getElementById(id);

  function showToast(msg) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function shortOriginUrl(slug) {
    const origin = window.location.origin || "https://sake.my.id";
    return `${origin}/${encodeURIComponent(slug)}`;
  }

  function shortDisplayLabel(slug) {
    const host = window.location.host || "sake.my.id";
    return `${host}/${slug}`;
  }

  async function apiRequest(path, options) {
    const opts = Object.assign({ method: "GET", headers: {} }, options || {});
    opts.headers = Object.assign({ "Accept": "application/json" }, opts.headers);
    if (state.token) {
      opts.headers["Authorization"] = `Bearer ${state.token}`;
    }
    if (opts.body && typeof opts.body === "object") {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(opts.body);
    }
    const res = await fetch(path, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`📋 Tersalin: ${label || text}`);
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      showToast(`📋 Tersalin: ${label || text}`);
    }
  }

  function openQrModal(url, title) {
    if (!window.MamunQR) {
      showToast("Modul QR belum siap");
      return;
    }
    const res = window.MamunQR.toSVG(url, {
      fg: "#070b15",
      bg: "#ffffff",
      pixelSize: 440,
      margin: 3,
      level: "M"
    });
    state.currentQr = { url, title: title || url, svg: res.svg };
    $("qrModalTitle").textContent = title || "QR Code Shortlink";
    $("qrPreviewBox").innerHTML = res.svg;
    $("qrUrlLabel").textContent = url;
    $("qrModal").classList.remove("hidden");
  }

  function downloadQrSvg() {
    if (!state.currentQr.svg) return;
    const blob = new Blob([state.currentQr.svg], { type: "image/svg+xml;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sake-qr-${Date.now()}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  function downloadQrPng() {
    if (!state.currentQr.svg) return;
    const img = new Image();
    const svgBlob = new Blob([state.currentQr.svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    img.onload = function () {
      const canvas = document.createElement("canvas");
      canvas.width = 1024;
      canvas.height = 1024;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 1024, 1024);
      ctx.drawImage(img, 0, 0, 1024, 1024);
      URL.revokeObjectURL(url);
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = `sake-qr-${Date.now()}.png`;
      a.click();
    };
    img.src = url;
  }

  function renderPublicLinks() {
    const grid = $("publicLinksGrid");
    if (!grid) return;
    if (!state.publicLinks.length) {
      grid.innerHTML = `<div class="shortlink-card card-3d"><div class="shortlink-title">Belum ada shortlink publik.</div></div>`;
      return;
    }
    grid.innerHTML = state.publicLinks.map((item) => {
      const fullShort = shortOriginUrl(item.slug);
      return `
        <article class="shortlink-card card-3d">
          <div class="shortlink-top">
            <a href="/${encodeURIComponent(item.slug)}" target="_blank" rel="noopener" class="shortlink-slug">
              <span>sake.my.id/</span>${escapeHtml(item.slug)}
            </a>
            <span class="badge badge-cyan">${escapeHtml(item.badge || "LINK")}</span>
          </div>
          <div class="shortlink-title">${escapeHtml(item.title)}</div>
          <div class="shortlink-dest" title="${escapeHtml(item.url)}">${escapeHtml(item.url)}</div>
          <div class="shortlink-actions">
            <span class="clicks-pill">⚡ ${Number(item.clicks || 0)} klik</span>
            <button type="button" class="btn-3d btn-dark btn-xs" data-copy="${escapeHtml(fullShort)}">📋 Salin</button>
            <button type="button" class="btn-3d btn-dark btn-xs" data-qr-url="${escapeHtml(fullShort)}" data-qr-title="sake.my.id/${escapeHtml(item.slug)}">🔳 QR</button>
            <a href="/${encodeURIComponent(item.slug)}" target="_blank" rel="noopener" class="btn-3d btn-cyan btn-xs">↗</a>
          </div>
        </article>
      `;
    }).join("");
  }

  async function loadPublicHub() {
    try {
      const data = await apiRequest("/api/public");
      state.authenticated = Boolean(data.authenticated);
      state.publicLinks = Array.isArray(data.links) ? data.links : [];
      if (data.stats) {
        $("statNodes").textContent = String(data.stats.liveNodes ?? 4);
        $("statLinks").textContent = String(data.stats.activeLinks ?? state.publicLinks.length);
        $("statClicks").textContent = String(data.stats.totalClicks ?? 0);
      }
      renderPublicLinks();
    } catch (_) {
      // Keep graceful UI fallback
    }
  }

  function renderAdminLinks() {
    const list = $("adminLinksList");
    $("adminCountLabel").textContent = `Daftar Semua Shortlink (${state.adminLinks.length})`;
    if (!state.adminLinks.length) {
      list.innerHTML = `<div class="muted-note">Belum ada shortlink tersimpan.</div>`;
      return;
    }
    list.innerHTML = state.adminLinks.map((item) => {
      const fullShort = shortOriginUrl(item.slug);
      const recent = Array.isArray(item.recentClicks) && item.recentClicks.length
        ? `Terakhir: ${item.recentClicks[0].device} (${item.recentClicks[0].ref})`
        : "Belum ada klik";
      return `
        <div class="admin-row">
          <div class="admin-row-info">
            <div class="admin-row-title">
              <code>/${escapeHtml(item.slug)}</code>
              <span>${escapeHtml(item.title)}</span>
              <span class="badge ${item.featured ? "badge-emerald" : "badge-violet"}">${item.featured ? "PUBLIK" : "PRIVAT"}</span>
            </div>
            <div class="admin-row-url">${escapeHtml(item.url)}</div>
            <div class="admin-row-meta">⚡ <strong>${Number(item.clicks || 0)} klik</strong> • ${escapeHtml(recent)}</div>
          </div>
          <div class="admin-row-actions">
            <button type="button" class="btn-3d btn-cyan btn-xs" data-copy="${escapeHtml(fullShort)}">📋 Salin</button>
            <button type="button" class="btn-3d btn-dark btn-xs" data-qr-url="${escapeHtml(fullShort)}" data-qr-title="sake.my.id/${escapeHtml(item.slug)}">🔳 QR</button>
            <button type="button" class="btn-3d btn-blue btn-xs" data-edit-slug="${escapeHtml(item.slug)}">✏️ Edit</button>
            <button type="button" class="btn-3d btn-danger btn-xs" data-del-slug="${escapeHtml(item.slug)}">🗑️</button>
          </div>
        </div>
      `;
    }).join("");
  }

  async function openAdminModal() {
    $("adminModal").classList.remove("hidden");
    $("adminLoginError").classList.add("hidden");
    $("linkFormFeedback").classList.add("hidden");
    if (state.authenticated) {
      try {
        const res = await apiRequest("/api/admin/links");
        state.adminLinks = res.links || [];
        $("adminLoginView").classList.add("hidden");
        $("adminStudioView").classList.remove("hidden");
        renderAdminLinks();
        return;
      } catch (_) {
        state.authenticated = false;
      }
    }
    $("adminLoginView").classList.remove("hidden");
    $("adminStudioView").classList.add("hidden");
    setTimeout(() => $("adminPassInput")?.focus(), 60);
  }

  function resetEditor() {
    $("editorModeTitle").textContent = "➕ Buat / Update Shortlink";
    $("linkSlugInput").value = "";
    $("linkTitleInput").value = "";
    $("linkUrlInput").value = "";
    $("linkBadgeInput").value = "SHORT";
    $("linkCategoryInput").value = "general";
    $("linkFeaturedInput").checked = false;
    $("linkFormFeedback").classList.add("hidden");
  }

  // Event bindings
  document.addEventListener("click", async (e) => {
    const qrBtn = e.target.closest("[data-qr-url]");
    if (qrBtn) {
      openQrModal(qrBtn.getAttribute("data-qr-url"), qrBtn.getAttribute("data-qr-title"));
      return;
    }

    const copyBtn = e.target.closest("[data-copy]");
    if (copyBtn) {
      copyText(copyBtn.getAttribute("data-copy"));
      return;
    }

    const closeBtn = e.target.closest("[data-close-modal]");
    if (closeBtn) {
      $(closeBtn.getAttribute("data-close-modal"))?.classList.add("hidden");
      return;
    }

    const editBtn = e.target.closest("[data-edit-slug]");
    if (editBtn) {
      const slug = editBtn.getAttribute("data-edit-slug");
      const found = state.adminLinks.find((x) => x.slug === slug);
      if (found) {
        $("editorModeTitle").textContent = `✏️ Edit Shortlink /${found.slug}`;
        $("linkSlugInput").value = found.slug;
        $("linkTitleInput").value = found.title || "";
        $("linkUrlInput").value = found.url || "";
        $("linkBadgeInput").value = found.badge || "SHORT";
        $("linkCategoryInput").value = found.category || "general";
        $("linkFeaturedInput").checked = Boolean(found.featured);
        $("linkUrlInput").focus();
      }
      return;
    }

    const delBtn = e.target.closest("[data-del-slug]");
    if (delBtn) {
      const slug = delBtn.getAttribute("data-del-slug");
      if (!window.confirm(`Hapus shortlink sake.my.id/${slug}?`)) return;
      try {
        const res = await apiRequest(`/api/admin/links?slug=${encodeURIComponent(slug)}`, { method: "DELETE" });
        state.adminLinks = res.links || [];
        renderAdminLinks();
        await loadPublicHub();
        showToast(`🗑️ Shortlink /${slug} dihapus`);
      } catch (err) {
        showToast(err.message);
      }
    }
  });

  $("quickJumpForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const raw = $("quickSlugInput").value.trim().replace(/^\/+/, "");
    if (!raw) {
      openAdminModal();
      return;
    }
    window.open(`/${encodeURIComponent(raw)}`, "_blank", "noopener");
  });

  $("openAdminBtn")?.addEventListener("click", openAdminModal);
  $("createLinkCta")?.addEventListener("click", openAdminModal);
  $("downloadQrSvgBtn")?.addEventListener("click", downloadQrSvg);
  $("downloadQrPngBtn")?.addEventListener("click", downloadQrPng);
  $("copyQrUrlBtn")?.addEventListener("click", () => copyText(state.currentQr.url));
  $("resetEditorBtn")?.addEventListener("click", resetEditor);

  $("waHelperBtn")?.addEventListener("click", () => {
    $("waHelperBox").classList.toggle("hidden");
  });

  $("applyWaBtn")?.addEventListener("click", () => {
    let phone = $("waPhoneInput").value.replace(/\D+/g, "");
    if (phone.startsWith("0")) phone = "62" + phone.slice(1);
    if (phone.length < 9) {
      showToast("Masukkan nomor WhatsApp yang valid");
      return;
    }
    const text = $("waTextInput").value.trim();
    const waUrl = text
      ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/${phone}`;
    $("linkUrlInput").value = waUrl;
    if (!$("linkTitleInput").value) $("linkTitleInput").value = "Chat WhatsApp Langsung";
    $("linkBadgeInput").value = "WHATSAPP";
    $("linkCategoryInput").value = "profile";
    $("waHelperBox").classList.add("hidden");
    showToast("💬 Link WhatsApp diterapkan ke URL tujuan");
  });

  $("adminLoginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errBox = $("adminLoginError");
    errBox.classList.add("hidden");
    try {
      const res = await apiRequest("/api/auth/login", {
        method: "POST",
        body: { password: $("adminPassInput").value }
      });
      state.authenticated = true;
      state.token = res.token || "";
      if (state.token) sessionStorage.setItem("sake_admin_token", state.token);
      $("adminPassInput").value = "";
      const listRes = await apiRequest("/api/admin/links");
      state.adminLinks = listRes.links || [];
      $("adminLoginView").classList.add("hidden");
      $("adminStudioView").classList.remove("hidden");
      renderAdminLinks();
      showToast("🔓 Login Admin berhasil");
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove("hidden");
    }
  });

  $("linkEditorForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fb = $("linkFormFeedback");
    fb.classList.add("hidden");
    try {
      const payload = {
        slug: $("linkSlugInput").value.trim(),
        title: $("linkTitleInput").value.trim(),
        url: $("linkUrlInput").value.trim(),
        badge: $("linkBadgeInput").value.trim(),
        category: $("linkCategoryInput").value,
        featured: $("linkFeaturedInput").checked
      };
      const res = await apiRequest("/api/admin/links", { method: "POST", body: payload });
      state.adminLinks = res.links || [];
      renderAdminLinks();
      await loadPublicHub();
      const savedSlug = res.link?.slug || payload.slug;
      resetEditor();
      copyText(shortOriginUrl(savedSlug), shortDisplayLabel(savedSlug));
    } catch (err) {
      fb.textContent = err.message;
      fb.classList.remove("hidden");
    }
  });

  $("exportLinksBtn")?.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state.adminLinks, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sake-shortlinks-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  });

  $("togglePwPanelBtn")?.addEventListener("click", () => {
    $("changePwForm").classList.toggle("hidden");
  });

  $("changePwForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest("/api/auth/password", {
        method: "POST",
        body: {
          currentPassword: $("currPwInput").value,
          newPassword: $("newPwInput").value
        }
      });
      state.token = res.token || "";
      if (state.token) sessionStorage.setItem("sake_admin_token", state.token);
      $("currPwInput").value = "";
      $("newPwInput").value = "";
      $("changePwForm").classList.add("hidden");
      showToast("🔑 Password Admin berhasil diperbarui");
    } catch (err) {
      showToast(err.message);
    }
  });

  $("adminLogoutBtn")?.addEventListener("click", async () => {
    await apiRequest("/api/auth/logout", { method: "POST" }).catch(() => {});
    state.authenticated = false;
    state.token = "";
    sessionStorage.removeItem("sake_admin_token");
    $("adminStudioView").classList.add("hidden");
    $("adminLoginView").classList.remove("hidden");
    showToast("Sesi Admin ditutup");
  });

  loadPublicHub();
})();
