/* Questions & Answers block (blocks/qa.liquid). Moved out of the block so the
   extension stays under Shopify's 100 KB Liquid limit. */
window.TrustQA = function (productId, storeLocale) {

  // Fallback only — the full set of languages is served by /apps/review (see
  // app/utils/widgetTranslations.server.js) to stay under Shopify's 100 KB
  // Liquid-content cap per theme app extension.
  var TRANSLATIONS_EN = { title: "Questions & Answers", ask: "Ask a question", namePlaceholder: "Your name", emailPlaceholder: "Your email", questionPlaceholder: "Type your question...", cancel: "Cancel", submit: "Submit", empty: "No questions yet. Be the first to ask!", requiredAlert: "Please fill all required fields", thanksAlert: "Thanks! Your question will appear once it's answered." };
  let T = TRANSLATIONS_EN;

  function applyTranslations(remoteT){
    T = remoteT || TRANSLATIONS_EN;
    document.getElementById("trust-qa-title").textContent = T.title;
    document.getElementById("trust-qa-open").textContent = T.ask;
    document.getElementById("trust-qa-name").placeholder = T.namePlaceholder;
    document.getElementById("trust-qa-email").placeholder = T.emailPlaceholder;
    document.getElementById("trust-qa-question").placeholder = T.questionPlaceholder;
    document.getElementById("trust-qa-cancel").textContent = T.cancel;
    document.getElementById("trust-qa-submit").textContent = T.submit;
    document.getElementById("trust-qa-empty").textContent = T.empty;
  }

  document.getElementById("trust-qa-open").onclick = function(){
    document.getElementById("trust-qa-form").style.display = "flex";
    this.style.display = "none";
  };
  document.getElementById("trust-qa-cancel").onclick = function(){
    document.getElementById("trust-qa-form").style.display = "none";
    document.getElementById("trust-qa-open").style.display = "inline-block";
  };

  function escapeHTML(text){
    return String(text || "").replace(/[&<>"']/g, function(c){
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  function renderQuestions(questions){
    const list  = document.getElementById("trust-qa-list");
    const empty = document.getElementById("trust-qa-empty");
    if(!questions.length){ list.innerHTML = ""; empty.style.display = "block"; return; }
    empty.style.display = "none";
    list.innerHTML = questions.map(function(q){
      const date = q.answeredAt ? new Date(q.answeredAt).toLocaleDateString(storeLocale || undefined) : "";
      return (
        '<div class="trust-qa__item">' +
          '<p class="trust-qa__q">' + escapeHTML(q.question) + '</p>' +
          '<p class="trust-qa__a">' + escapeHTML(q.answer) + '</p>' +
          '<div class="trust-qa__meta">' + escapeHTML(q.customer) + (date ? ' · ' + date : '') + '</div>' +
        '</div>'
      );
    }).join("");
  }

  function loadQuestions(){
    fetch('/apps/review?type=questions&productId=' + encodeURIComponent(productId) + '&locale=' + encodeURIComponent(storeLocale) + (window.Shopify&&window.Shopify.designMode?'&designMode=1':''))
      .then(function(res){ return res.json(); })
      .then(function(data){
        applyTranslations(data.translations);
        renderQuestions(data.questions || []);
        // Theme editor only: sample questions when this product has none yet.
        if (data.demo && (data.questions || []).length) {
          document.getElementById("trust-qa-list").insertAdjacentHTML("afterbegin",
            '<div class="tr-sample-tag" style="display:inline-block;margin:0 0 8px;padding:3px 8px;border-radius:6px;background:#fff4d6;color:#5c4400;font:600 11px/1.4 system-ui,-apple-system,sans-serif">Sample questions, only shown in the theme editor. Your store shows your real answered questions.</div>');
        }
      })
      .catch(function(e){ console.error("Q&A load error:", e); });
  }

  function applyStyle(){
    fetch('/apps/review?type=widget-defaults&widgetKey=questions_answers')
      .then(function(res){ return res.json(); })
      .then(function(data){
        const s = data.settings || {};
        const root = document.querySelector(".trust-qa");
        if(!root) return;
        root.style.setProperty("--qa-accent", s.accentColor || "#1a1a1a");
        root.style.setProperty("--qa-text", s.textColor || "#1a1a1a");
        root.style.setProperty("--qa-font", s.fontFamily || "inherit");
      })
      .catch(function(e){ console.error("Q&A style error:", e); });
  }

  function showMsg(text, isError){
    var el = document.getElementById("trust-qa-msg");
    if(!el){
      el = document.createElement("div");
      el.id = "trust-qa-msg";
      el.setAttribute("role", "status");
      el.style.cssText = "margin:8px 0;font-size:14px;";
      var anchor = document.getElementById("trust-qa-submit");
      anchor.parentNode.parentNode.insertBefore(el, anchor.parentNode.nextSibling);
    }
    el.style.color = isError ? "#b42318" : "#067647";
    el.textContent = text;
  }

  document.getElementById("trust-qa-submit").onclick = function(){
    const name     = document.getElementById("trust-qa-name").value.trim();
    const email    = document.getElementById("trust-qa-email").value.trim();
    const question = document.getElementById("trust-qa-question").value.trim();

    if(!name || !email || !question){
      showMsg(T.requiredAlert, true);
      return;
    }

    fetch('/apps/review', {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "question", productId: productId, customer: name, email: email, question: question }),
    })
      .then(function(res){ if(!res.ok) throw new Error("Question submit failed"); return res.json(); })
      .then(function(){
        document.getElementById("trust-qa-name").value = "";
        document.getElementById("trust-qa-email").value = "";
        document.getElementById("trust-qa-question").value = "";
        document.getElementById("trust-qa-form").style.display = "none";
        document.getElementById("trust-qa-open").style.display = "inline-block";
        showMsg(T.thanksAlert, false);
      })
      .catch(function(e){ console.error(e); });
  };

  loadQuestions();
  applyStyle();
};
