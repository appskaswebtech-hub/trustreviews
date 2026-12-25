(function(){
  // Review-reward coupon popup (assets/coupon-popup.js), loaded only when the
  // server returns a coupon after a review is submitted. Captured before the
  // early return below: document.currentScript is only set during this run.
  var TR_ASSET_BASE = ((document.currentScript && document.currentScript.src) || '').replace(/[^\/?#]*([?#].*)?$/, '');
  function trShowCoupon(coupon) {
    if (!coupon || !coupon.code) return;
    if (window.TrustReviewsCoupon) return window.TrustReviewsCoupon.show(coupon);
    if (!TR_ASSET_BASE) return;
    var sc = document.createElement('script'); sc.src = TR_ASSET_BASE + 'coupon-popup.js';
    sc.onload = function () { if (window.TrustReviewsCoupon) window.TrustReviewsCoupon.show(coupon); };
    document.head.appendChild(sc);
  }
  var section = document.querySelector(".rs-section");
  if(!section) return;

  var productId    = section.dataset.productId;
  var productTitle = section.dataset.productTitle;
  var storeLocale  = section.dataset.locale;
  var showVerified = section.dataset.showVerified === "true";
  var seoEnabled   = section.dataset.seoEnabled !== "false";

  var rating = 0;
  var allReviews = [];
  var currentSort = "newest";
  var currentPage = 1;
  var perPage = 10;

  var T = {
    basedOn: "Based on", reviewsWord: "reviews", writeReview: "Write a Review", close: "Close",
    ratingQuestion: "What would you rate this product?", reviewTitleLabel: "Review title",
    reviewTitlePlaceholder: "Summarize your experience...",
    feedbackLabel: "Tell us your feedback about the product",
    feedbackPlaceholder: "Share your experience with this product...",
    chooseFile: "Choose file", noFileChosen: "No file chosen",
    uploadLabel: "Upload image/video", nameLabel: "Your name", namePlaceholder: "Name",
    emailLabel: "Your email address", emailPlaceholder: "Email", cancel: "Cancel", submit: "Submit",
    requiredFieldsAlert: "Please fill all required fields",
    prev: "← Prev", next: "Next →", page: "Page", of: "of",
    verified: "Verified", outOf5: "out of 5", noResults: "No reviews yet.",
    sortOptions: { newest: "Most Recent", oldest: "Oldest First", highest: "Highest Rated", lowest: "Lowest Rated", helpful: "Most Helpful" },
  };

  function setText(id, text){ var el = document.getElementById(id); if(el) el.textContent = text; }
  function setPlaceholder(id, text){ var el = document.getElementById(id); if(el) el.placeholder = text; }

  // Headings nobody typed (block default) are swapped for the store-language translation; the merchant's own text is kept.
  function isStockHeading(s){ s=String(s||'').trim().toLowerCase().replace(/[.!\s]+$/,''); return !s||s==='what our customers say'||s==='customer reviews'||s==="ce qu'en disent ceux qui l'ont essayé"; }
  // Newer strings, bundled so they translate even when the server's response
  // predates them. Filled in only where the server didn't send the key.
  var TR_EXTRA = {"en":{"noReviewsYet":"No reviews yet. Be the first to write one!","chooseFile":"Choose file","noFileChosen":"No file chosen"},"hi":{"noReviewsYet":"अभी तक कोई समीक्षा नहीं। पहली समीक्षा आप लिखें!","chooseFile":"फ़ाइल चुनें","noFileChosen":"कोई फ़ाइल चयनित नहीं"},"es":{"noReviewsYet":"Aún no hay reseñas. ¡Sé el primero en escribir una!","chooseFile":"Elegir archivo","noFileChosen":"Ningún archivo seleccionado"},"fr":{"noReviewsYet":"Aucun avis pour le moment. Soyez le premier à en écrire un !","chooseFile":"Choisir un fichier","noFileChosen":"Aucun fichier choisi"},"de":{"noReviewsYet":"Noch keine Bewertungen. Schreiben Sie die erste!","chooseFile":"Datei auswählen","noFileChosen":"Keine Datei ausgewählt"},"it":{"noReviewsYet":"Ancora nessuna recensione. Scrivi la prima!","chooseFile":"Scegli file","noFileChosen":"Nessun file selezionato"},"pt":{"noReviewsYet":"Ainda não há avaliações. Seja o primeiro a escrever uma!","chooseFile":"Escolher arquivo","noFileChosen":"Nenhum arquivo escolhido"},"nl":{"noReviewsYet":"Nog geen reviews. Wees de eerste die er een schrijft!","chooseFile":"Bestand kiezen","noFileChosen":"Geen bestand gekozen"},"ar":{"noReviewsYet":"لا توجد تقييمات بعد. كن أول من يكتب تقييماً!","chooseFile":"اختر ملفاً","noFileChosen":"لم يتم اختيار ملف"},"zh":{"noReviewsYet":"暂无评论，来写第一条评论吧！","chooseFile":"选择文件","noFileChosen":"未选择任何文件"},"ja":{"noReviewsYet":"まだレビューがありません。最初のレビューを書いてみませんか？","chooseFile":"ファイルを選択","noFileChosen":"ファイルが選択されていません"},"ru":{"noReviewsYet":"Пока нет отзывов. Будьте первым, кто его напишет!","chooseFile":"Выберите файл","noFileChosen":"Файл не выбран"},"tr":{"noReviewsYet":"Henüz değerlendirme yok. İlk yazan siz olun!","chooseFile":"Dosya seç","noFileChosen":"Dosya seçilmedi"},"pl":{"noReviewsYet":"Brak jeszcze opinii. Napisz pierwszą!","chooseFile":"Wybierz plik","noFileChosen":"Nie wybrano pliku"},"ko":{"noReviewsYet":"아직 리뷰가 없습니다. 첫 번째 리뷰를 작성해 보세요!","chooseFile":"파일 선택","noFileChosen":"선택된 파일 없음"}};
  function fillExtraStrings(t, lang){
    var x = TR_EXTRA[(lang || "").split("-")[0].toLowerCase()] || TR_EXTRA.en;
    ["chooseFile","noFileChosen"].forEach(function(k){ if(t && !t[k]) t[k] = x[k]; });
    return t;
  }
  function applyTranslations(remoteT){
    T = fillExtraStrings(remoteT || T, storeLocale);
    var rsHeading = section && section.querySelector(".rs-heading");
    if (rsHeading && isStockHeading(rsHeading.textContent) && T.customerReviews) rsHeading.textContent = T.customerReviews;
    setText("rs-based-on-label", T.basedOn);
    setText("rs-reviews-word", T.reviewsWord);
    setText("rs-out-of", T.outOf5);
    setText("rs-no-results", T.noResults);
    setText("rs-write-label", T.writeReview);
    setText("rs-form-title", T.writeReview);
    setText("rs-rating-question", T.ratingQuestion);
    setText("rs-review-title-label", T.reviewTitleLabel);
    setPlaceholder("rs-review-title", T.reviewTitlePlaceholder);
    setText("rs-feedback-label", T.feedbackLabel);
    setPlaceholder("rs-comment", T.feedbackPlaceholder);
    setText("rs-upload-label", T.uploadLabel);
    setText("rs-file-choose-btn", T.chooseFile || "Choose file");
    var rsFile = document.getElementById("rs-review-file");
    if(!rsFile || !rsFile.files || !rsFile.files[0]) setText("rs-file-status", T.noFileChosen || "No file chosen");
    setText("rs-name-label", T.nameLabel);
    setPlaceholder("rs-name", T.namePlaceholder);
    setText("rs-email-label", T.emailLabel);
    setPlaceholder("rs-email", T.emailPlaceholder);
    setText("rs-cancel-btn", T.cancel);
    setText("rs-submit-btn", T.submit);
    if (T.sortOptions) {
      document.querySelectorAll(".rs-sort-option").forEach(function(el){
        var key = el.dataset.sort;
        if (T.sortOptions[key]) el.textContent = T.sortOptions[key];
      });
      var activeOpt = document.querySelector(".rs-sort-option.active");
      setText("rs-sort-btn", (activeOpt ? activeOpt.textContent : T.sortOptions.newest) + " ▾");
    }
  }

  function showToast(message, type){
    var container = document.getElementById("rs-toast-container");
    var toast = document.createElement("div");
    toast.className = "rs-toast" + (type === "error" ? " rs-toast-error" : "");
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(function(){ if(toast.parentElement) toast.remove(); }, 3500);
  }

  function escapeHTML(text){
    return String(text || "").replace(/[&<>"']/g, function(c){
      return { "&":"&amp;", "<":"&lt;", ">":"&gt;", "\"":"&quot;", "'":"&#39;" }[c];
    });
  }

  function starsHTML(n){
    var s = "";
    for(var i = 1; i <= 5; i++){ s += i <= n ? "★" : '<span class="dim">★</span>'; }
    return s;
  }

  /* ── OPEN / CLOSE FORM ── */
  var openBtn = document.getElementById("rs-open-review");
  if(openBtn){
    openBtn.onclick = function(){
      document.getElementById("rs-review-form").style.display = "block";
      this.style.display = "none";
    };
  }
  function rsCloseReview(){
    var form = document.getElementById("rs-review-form");
    if(form) form.style.display = "none";
    var btn = document.getElementById("rs-open-review");
    if(btn) btn.style.display = "inline-block";
  }
  window.rsCloseReview = rsCloseReview;

  /* ── STAR CLICK ── */
  document.querySelectorAll("#rs-star-rating span").forEach(function(star){
    star.addEventListener("click", function(){
      rating = this.dataset.value;
      document.querySelectorAll("#rs-star-rating span").forEach(function(s, i){ s.classList.toggle("active", i < rating); });
    });
  });

  /* ── FILE PREVIEW ── */
  window.rsPreviewFile = function(event){
    var file = event.target.files[0];
    var preview = document.getElementById("rs-file-preview");
    preview.innerHTML = "";
    setText("rs-file-status", file ? file.name : (T.noFileChosen || "No file chosen"));
    if(!file) return;
    var url = URL.createObjectURL(file);
    if(file.type.startsWith("image/")) preview.innerHTML = '<img class="tr-extensions-product-review-assets-reviews-summary-img-1" src="' + url + '">';
    else if(file.type.startsWith("video/")) preview.innerHTML = '<video class="tr-extensions-product-review-assets-reviews-summary-video-2" src="' + url + '" controls></video>';
  };

  /* ── SORT MENU ── */
  window.rsToggleSortMenu = function(){
    var menu = document.getElementById("rs-sort-menu");
    menu.style.display = menu.style.display === "none" ? "block" : "none";
  };
  window.rsSelectSort = function(el){
    document.querySelectorAll(".rs-sort-option").forEach(function(o){ o.classList.remove("active"); });
    el.classList.add("active");
    currentSort = el.dataset.sort;
    document.getElementById("rs-sort-menu").style.display = "none";
    document.getElementById("rs-sort-btn").textContent = el.textContent + " ▾";
    currentPage = 1;
    renderReviews();
  };
  document.addEventListener("click", function(e){
    if(!e.target.closest(".rs-sort-wrap")){
      var menu = document.getElementById("rs-sort-menu");
      if(menu) menu.style.display = "none";
    }
  });

  /* ── BREAKDOWN BARS ── */
  function renderBreakdown(reviews, total){
    var el = document.getElementById("rs-breakdown");
    var html = "";
    [5, 4, 3, 2, 1].forEach(function(n){
      var count = 0;
      for(var i = 0; i < reviews.length; i++){ if(reviews[i].rating === n) count++; }
      var pct = total ? Math.round((count / total) * 100) : 0;
      html += '<div class="rs-breakdown-row">' +
        '<span class="tr-extensions-product-review-assets-reviews-summary-span-3">' + n + '★</span>' +
        '<div class="rs-bar-track"><div class="rs-bar-fill" style="width:' + pct + '%"></div></div>' +
        '<span class="rs-bar-count">' + count + '</span>' +
      '</div>';
    });
    el.innerHTML = html;
  }

  /* ── CARD MARKUP ── */
  function buildCardHTML(r){
    var date = r.createdAt ? new Date(r.createdAt).toLocaleDateString(storeLocale || undefined, { year: "numeric", month: "2-digit", day: "2-digit" }) : "";
    var verifiedHTML = (showVerified && r.isVerified) ? '<span class="rs-verified-badge">' + escapeHTML(T.verified || "Verified") + '</span>' : "";
    var titleHTML = r.title ? '<div class="rs-card-title">' + escapeHTML(r.title) + '</div>' : "";
    var mediaHTML = "";
    if(r.mediaUrl){
      var src = /^https?:\/\//i.test(r.mediaUrl) ? r.mediaUrl : ("https://trustreviews.kaswebtechsolutions.com" + r.mediaUrl);
      mediaHTML = r.mediaType && r.mediaType.startsWith("video/")
        ? '<div class="rs-card-media"><video class="tr-extensions-product-review-assets-reviews-summary-video-4" src="' + escapeHTML(src) + '" controls></video></div>'
        : '<div class="rs-card-media"><img class="tr-extensions-product-review-assets-reviews-summary-img-5" src="' + escapeHTML(src) + '" alt="Review media"></div>';
    }
    return (
      '<div class="rs-review-card">' +
        '<div class="rs-card-date">' + date + '</div>' +
        '<div class="rs-card-stars">' + starsHTML(r.rating) + '</div>' +
        '<div class="rs-card-head">' +
          '<span class="rs-avatar-icon">👤</span>' +
          '<span class="rs-card-author">' + escapeHTML(r.customer || "Anonymous") + '</span>' +
          verifiedHTML +
        '</div>' +
        titleHTML +
        '<p class="rs-card-comment">' + escapeHTML(r.comment || "") + '</p>' +
        mediaHTML +
        // Merchant's public reply (Admin → Reviews → Reply)
        (r.reply ? '<div class="rs-card-reply"><span class="rs-card-reply-label">' + escapeHTML(T.storeReplyLabel || "Store reply") + '</span><p>' + escapeHTML(r.reply) + '</p></div>' : '') +
      '</div>'
    );
  }

  /* ── PAGINATION (numbered) ── */
  function buildPageList(current, total){
    var pages = [];
    var push = function(p){ if(pages[pages.length - 1] !== p) pages.push(p); };
    push(1);
    if(current > 3) push("…");
    for(var p = Math.max(2, current - 1); p <= Math.min(total - 1, current + 1); p++) push(p);
    if(current < total - 2) push("…");
    if(total > 1) push(total);
    return pages;
  }

  function renderPagination(totalPages){
    var el = document.getElementById("rs-pagination");
    if(totalPages <= 1){ el.style.display = "none"; el.innerHTML = ""; return; }
    el.style.display = "flex";
    var html = '<button class="rs-page-arrow" id="rs-prev-btn" ' + (currentPage <= 1 ? "disabled" : "") + '>&lsaquo;</button>';
    buildPageList(currentPage, totalPages).forEach(function(p){
      html += p === "…"
        ? '<span class="rs-page-ellipsis">…</span>'
        : '<button class="rs-page-num' + (p === currentPage ? " active" : "") + '" data-page="' + p + '">' + p + '</button>';
    });
    html += '<button class="rs-page-arrow" id="rs-next-btn" ' + (currentPage >= totalPages ? "disabled" : "") + '>&rsaquo;</button>';
    el.innerHTML = html;
    document.getElementById("rs-prev-btn").onclick = function(){ goToPage(currentPage - 1); };
    document.getElementById("rs-next-btn").onclick = function(){ goToPage(currentPage + 1); };
    el.querySelectorAll(".rs-page-num").forEach(function(btn){
      btn.onclick = function(){ goToPage(Number(btn.dataset.page)); };
    });
  }

  function goToPage(p){
    currentPage = p;
    renderReviews();
    document.querySelector(".rs-section").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ── RENDER REVIEWS ── */
  function renderReviews(){
    var container = document.getElementById("rs-review-list");
    var noResults = document.getElementById("rs-no-results");

    var sorted = allReviews.slice().sort(function(a, b){
      if(currentSort === "newest")  return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      if(currentSort === "oldest")  return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
      if(currentSort === "highest") return b.rating - a.rating;
      if(currentSort === "lowest")  return a.rating - b.rating;
      if(currentSort === "helpful") return (b.likes || 0) - (a.likes || 0);
      return 0;
    });

    if(sorted.length === 0){
      container.innerHTML = "";
      noResults.style.display = "block";
      renderPagination(0);
      return;
    }
    noResults.style.display = "none";

    var totalPages = Math.max(1, Math.ceil(sorted.length / perPage));
    if(currentPage > totalPages) currentPage = totalPages;
    var pageItems = sorted.slice((currentPage - 1) * perPage, currentPage * perPage);

    container.innerHTML = pageItems.map(buildCardHTML).join("");
    renderPagination(totalPages);
  }

  function injectStructuredData(avgRating, total, reviews) {
    if (!seoEnabled || !productTitle || !total) return;
    var sid = 'rs-ld-json';
    if (document.getElementById(sid)) return;
    var schema = {
      "@context": "https://schema.org/", "@type": "Product", "name": productTitle,
      "aggregateRating": { "@type": "AggregateRating", "ratingValue": avgRating.toFixed(1), "reviewCount": String(total), "bestRating": "5", "worstRating": "1" },
      "review": reviews.slice(0, 20).map(function(r) {
        return { "@type": "Review", "author": { "@type": "Person", "name": r.customer || "Customer" }, "reviewRating": { "@type": "Rating", "ratingValue": String(r.rating), "bestRating": "5", "worstRating": "1" }, "reviewBody": r.comment || "", "datePublished": r.createdAt ? r.createdAt.split("T")[0] : undefined };
      })
    };
    var sc = document.createElement("script"); sc.id = sid; sc.type = "application/ld+json"; sc.textContent = JSON.stringify(schema); document.head.appendChild(sc);
  }

  /* ── LOAD REVIEWS ── */
  async function loadReviews(){
    try {
      var res = await fetch("/apps/review?productId=" + encodeURIComponent(productId) + "&locale=" + encodeURIComponent(storeLocale) + (window.Shopify&&window.Shopify.designMode?'&designMode=1':''));
      if(!res.ok) throw new Error("Unable to load reviews");
      var data = await res.json();
      allReviews = data.reviews || [];
      applyTranslations(data.translations);

      var total = Number(data.total || 0);
      var avg = Number(data.averageRating || 0);
      document.getElementById("rs-avg-rating").textContent = total ? avg.toFixed(1) : "0.0";
      document.getElementById("rs-total-reviews").textContent = total;
      document.getElementById("rs-avg-stars").innerHTML = starsHTML(Math.round(avg));

      renderBreakdown(allReviews, total);
      injectStructuredData(avg, total, allReviews);
      renderReviews();
    } catch(e){
      console.error("Reviews summary load error:", e);
    }
  }

  /* ── SUBMIT REVIEW ── */
  window.rsSubmitReview = async function(){
    var name = document.getElementById("rs-name").value.trim();
    var email = document.getElementById("rs-email").value.trim();
    var comment = document.getElementById("rs-comment").value.trim();
    var title = document.getElementById("rs-review-title").value.trim();
    var file = document.getElementById("rs-review-file")?.files[0];

    if(!name || !email || !comment || rating == 0){
      showToast(T.requiredFieldsAlert, "error");
      return;
    }

    var uploadedFile = null;
    try {
      if(file){
        var fd = new FormData();
        fd.append("file", file);
        var uploadRes = await fetch("/apps/review", { method: "POST", body: fd });
        uploadedFile = await uploadRes.json();
        if(!uploadedFile.success) throw new Error("File upload failed");
      }

      var payload = {
        email: email, productId: productId, rating: rating, comment: comment, title: title, customer: name,
        mediaUrl: uploadedFile?.url || null, mediaType: uploadedFile?.mediaType || null, fileName: uploadedFile?.fileName || null,
        orderToken: (function(){try{var t=new URLSearchParams(location.search).get('tr_rq');if(t)sessionStorage.setItem('tr_rq',t);return t||sessionStorage.getItem('tr_rq');}catch(e){return null;}})(),
      };

      var response = await fetch("/apps/review", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      if(!response.ok) throw new Error("Review submit failed");
      var result = await response.json().catch(function(){ return null; });

      showToast("Review submitted and sent for approval.", "success");
      document.getElementById("rs-name").value = "";
      document.getElementById("rs-email").value = "";
      document.getElementById("rs-comment").value = "";
      document.getElementById("rs-review-title").value = "";
      if(document.getElementById("rs-review-file")) document.getElementById("rs-review-file").value = "";
      var preview = document.getElementById("rs-file-preview");
      if(preview) preview.innerHTML = "";
      rating = 0;
      document.querySelectorAll("#rs-star-rating span").forEach(function(s){ s.classList.remove("active"); });
      rsCloseReview();
      loadReviews();
      if (result && result.coupon) setTimeout(function(){ trShowCoupon(result.coupon); }, 400);
    } catch(err){
      console.error(err);
      showToast(err.message || "Error submitting review. Please try again.", "error");
    }
  };

  /* ── FORM STYLE (reuses the same admin settings as the Product Review block) ── */
  async function applyFormStyle(){
    try {
      var res = await fetch("/apps/review?type=form-settings");
      if(!res.ok) return;
      var data = await res.json();
      var s = data.settings || {};
      if(!section) return;
      section.style.setProperty("--rs-accent-color", s.accentColor || "#6B5BD6");
      section.style.setProperty("--rs-font", s.fontFamily || "inherit");
    } catch(e){
      console.error("Reviews summary style error:", e);
    }
  }

  loadReviews();
  applyFormStyle();
})();
