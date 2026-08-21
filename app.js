(() => {
  "use strict";

  const STORAGE_KEY = "sudoku-lecture-state-v1";
  const THEME_KEY = "sudoku-lecture-theme-v1";
  const meta = window.LECTURE_META || { totalQuestions: 0, chapters: [] };
  const cards = [...document.querySelectorAll(".question-card")];
  const chapters = [...document.querySelectorAll("[data-chapter]")];
  const searchInput = document.querySelector("#search");
  const chapterFilter = document.querySelector("#chapter-filter");
  const statusFilter = document.querySelector("#status-filter");
  const emptyState = document.querySelector('[data-role="empty-state"]');
  const resultCount = document.querySelector('[data-role="result-count"]');
  const clearFilterButtons = [
    ...document.querySelectorAll('[data-action="clear-filters"]'),
  ];
  const backToTop = document.querySelector(".back-to-top");
  const overlay = document.querySelector(".mobile-overlay");
  const diagramFilterButton = document.querySelector(
    '[data-action="toggle-diagrams"]'
  );

  let state = loadState();
  let saveTimer = null;
  let diagramOnly = false;

  function loadState() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return value && typeof value === "object" ? value : {};
    } catch {
      return {};
    }
  }

  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // 浏览器禁用本地存储时，交互仍可在当前页面继续使用。
      }
    }, 120);
  }

  function questionState(id) {
    if (!state[id]) {
      state[id] = { status: "new", note: "" };
    }
    return state[id];
  }

  function statusLabel(status) {
    if (status === "mastered") return "已掌握";
    if (status === "review") return "需复习";
    return "未学习";
  }

  function applyCardState(card) {
    const id = card.dataset.questionId;
    const saved = questionState(id);
    const status = ["new", "review", "mastered"].includes(saved.status)
      ? saved.status
      : "new";
    saved.status = status;
    card.dataset.status = status;

    const chip = card.querySelector('[data-role="status-chip"]');
    if (chip) chip.textContent = statusLabel(status);

    const note = card.querySelector('[data-role="note"]');
    if (note) note.value = saved.note || "";

    card.querySelectorAll('[data-action="rate"]').forEach((button) => {
      const active = button.dataset.rate === status;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function updateProgress() {
    const mastered = cards.filter(
      (card) => questionState(card.dataset.questionId).status === "mastered"
    ).length;
    const total = meta.totalQuestions || cards.length;
    const ratio = total ? (mastered / total) * 100 : 0;

    document.querySelectorAll('[data-role="progress-text"]').forEach((node) => {
      node.textContent = mastered + " / " + total;
    });
    document.querySelectorAll('[data-role="progress-bar"]').forEach((node) => {
      node.style.width = ratio + "%";
    });

    meta.chapters.forEach((chapter) => {
      const sectionCards = cards.filter(
        (card) => card.dataset.sectionId === chapter.id
      );
      const sectionMastered = sectionCards.filter(
        (card) => questionState(card.dataset.questionId).status === "mastered"
      ).length;
      const label = document.querySelector(
        '[data-section-progress="' + chapter.id + '"]'
      );
      if (label) {
        label.textContent = sectionMastered + "/" + sectionCards.length;
      }
    });
  }

  function normalize(value) {
    return value.trim().toLocaleLowerCase("zh-CN");
  }

  function applyFilters() {
    const query = normalize(searchInput?.value || "");
    const section = chapterFilter?.value || "all";
    const status = statusFilter?.value || "all";
    let visibleCount = 0;

    cards.forEach((card) => {
      const cardStatus = questionState(card.dataset.questionId).status || "new";
      const matchesQuery = !query || card.dataset.search.includes(query);
      const matchesSection =
        section === "all" || card.dataset.sectionId === section;
      const matchesStatus = status === "all" || cardStatus === status;
      const matchesDiagram =
        !diagramOnly || card.dataset.hasExample === "true";
      const visible =
        matchesQuery && matchesSection && matchesStatus && matchesDiagram;
      card.hidden = !visible;
      if (visible) visibleCount += 1;
    });

    chapters.forEach((chapter) => {
      const hasVisible = [...chapter.querySelectorAll(".question-card")].some(
        (card) => !card.hidden
      );
      chapter.hidden = !hasVisible;
    });

    if (resultCount) {
      resultCount.textContent = "显示 " + visibleCount + " 道问题";
    }
    if (emptyState) emptyState.hidden = visibleCount !== 0;

    const filtered = Boolean(
      query || section !== "all" || status !== "all" || diagramOnly
    );
    clearFilterButtons.forEach((button) => {
      if (button.closest(".empty-state")) return;
      button.hidden = !filtered;
    });
  }

  function visibleCards() {
    return cards.filter((card) => !card.hidden);
  }

  function scrollToCard(card) {
    if (!card) return;
    card.scrollIntoView({ behavior: "smooth", block: "start" });
    window.setTimeout(() => card.focus({ preventScroll: true }), 360);
  }

  function toggleAnswer(card, force, typeset = true) {
    const panel = card.querySelector(".answer-panel");
    const button = card.querySelector('[data-action="toggle-answer"]');
    if (!panel || !button) return;
    const shouldOpen =
      typeof force === "boolean" ? force : Boolean(panel.hidden);
    panel.hidden = !shouldOpen;
    button.setAttribute("aria-expanded", String(shouldOpen));
    button.textContent = shouldOpen ? "收起解答" : "显示解答";
    if (shouldOpen && typeset && window.MathJax?.typesetPromise) {
      window.MathJax.typesetPromise([panel]).catch(() => {});
    }
  }

  function toggleNotes(card) {
    const panel = card.querySelector(".notes-panel");
    const button = card.querySelector('[data-action="toggle-notes"]');
    if (!panel || !button) return;
    panel.hidden = !panel.hidden;
    button.setAttribute("aria-expanded", String(!panel.hidden));
    button.textContent = panel.hidden ? "我的推导" : "收起推导";
    if (!panel.hidden) {
      card.querySelector('[data-role="note"]')?.focus();
    }
  }

  function setStatus(card, status) {
    const id = card.dataset.questionId;
    questionState(id).status = status;
    applyCardState(card);
    saveState();
    updateProgress();
    applyFilters();
  }

  function clearFilters() {
    if (searchInput) searchInput.value = "";
    if (chapterFilter) chapterFilter.value = "all";
    if (statusFilter) statusFilter.value = "all";
    diagramOnly = false;
    if (diagramFilterButton) {
      diagramFilterButton.classList.remove("active");
      diagramFilterButton.setAttribute("aria-pressed", "false");
      diagramFilterButton.textContent = "仅看盘面题";
    }
    applyFilters();
  }

  function openMenu() {
    document.body.classList.add("menu-open");
    if (overlay) overlay.hidden = false;
  }

  function closeMenu() {
    document.body.classList.remove("menu-open");
    if (overlay) overlay.hidden = true;
  }

  document.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const action = target.dataset.action;
    const card = target.closest(".question-card");

    if (action === "toggle-answer" && card) {
      toggleAnswer(card);
    } else if (action === "toggle-notes" && card) {
      toggleNotes(card);
    } else if (action === "rate" && card) {
      setStatus(card, target.dataset.rate);
    } else if (action === "next" && card) {
      const current = visibleCards();
      const index = current.indexOf(card);
      scrollToCard(current[index + 1] || current[0]);
    } else if (action === "continue") {
      const next =
        cards.find(
          (item) => questionState(item.dataset.questionId).status !== "mastered"
        ) || cards[0];
      clearFilters();
      window.setTimeout(() => scrollToCard(next), 0);
    } else if (action === "random") {
      const pool = visibleCards().filter(
        (item) => questionState(item.dataset.questionId).status !== "mastered"
      );
      const fallback = visibleCards();
      const choices = pool.length ? pool : fallback;
      scrollToCard(choices[Math.floor(Math.random() * choices.length)]);
    } else if (action === "toggle-diagrams") {
      diagramOnly = !diagramOnly;
      target.classList.toggle("active", diagramOnly);
      target.setAttribute("aria-pressed", String(diagramOnly));
      target.textContent = diagramOnly ? "显示全部题" : "仅看盘面题";
      applyFilters();
    } else if (action === "expand-visible") {
      const shown = visibleCards();
      shown.forEach((item) => toggleAnswer(item, true, false));
      if (window.MathJax?.typesetPromise) {
        const panels = shown.map((item) => item.querySelector(".answer-panel"));
        window.MathJax.typesetPromise(panels).catch(() => {});
      }
    } else if (action === "collapse-all") {
      cards.forEach((item) => toggleAnswer(item, false, false));
    } else if (action === "clear-filters") {
      clearFilters();
    } else if (action === "top") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (action === "theme") {
      const next =
        document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        // 无本地存储时仍切换当前页面主题。
      }
    } else if (action === "reset") {
      if (window.confirm("确定清除全部掌握状态与个人草稿吗？此操作无法撤销。")) {
        state = {};
        try {
          localStorage.removeItem(STORAGE_KEY);
        } catch {
          // 忽略浏览器存储限制。
        }
        cards.forEach((item) => {
          applyCardState(item);
          toggleAnswer(item, false, false);
          const notes = item.querySelector(".notes-panel");
          const notesButton = item.querySelector('[data-action="toggle-notes"]');
          if (notes) notes.hidden = true;
          if (notesButton) {
            notesButton.textContent = "我的推导";
            notesButton.setAttribute("aria-expanded", "false");
          }
        });
        updateProgress();
        applyFilters();
      }
    } else if (action === "open-menu") {
      openMenu();
    } else if (action === "close-menu") {
      closeMenu();
    }
  });

  document.addEventListener("input", (event) => {
    if (event.target === searchInput) {
      applyFilters();
      return;
    }
    if (event.target.matches('[data-role="note"]')) {
      const card = event.target.closest(".question-card");
      if (!card) return;
      questionState(card.dataset.questionId).note = event.target.value;
      saveState();
    }
  });

  chapterFilter?.addEventListener("change", applyFilters);
  statusFilter?.addEventListener("change", applyFilters);

  document.addEventListener("keydown", (event) => {
    const editable = /INPUT|TEXTAREA|SELECT/.test(
      document.activeElement?.tagName
    );
    if (event.key === "/" && !editable) {
      event.preventDefault();
      searchInput?.focus();
    }
    if (event.key === "Escape") {
      closeMenu();
      if (document.activeElement === searchInput && searchInput.value) {
        searchInput.value = "";
        applyFilters();
      }
    }
  });

  document.querySelectorAll(".chapter-link").forEach((link) => {
    link.addEventListener("click", () => closeMenu());
  });

  let theme = "light";
  try {
    theme =
      localStorage.getItem(THEME_KEY) ||
      (window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light");
  } catch {
    theme = window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  document.documentElement.dataset.theme = theme;

  cards.forEach(applyCardState);
  updateProgress();
  applyFilters();

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (!visible) return;
        document.querySelectorAll("[data-nav-section]").forEach((link) => {
          link.classList.toggle(
            "active",
            link.dataset.navSection === visible.target.dataset.chapter
          );
        });
      },
      { rootMargin: "-15% 0px -70% 0px", threshold: [0.05, 0.25] }
    );
    chapters.forEach((chapter) => observer.observe(chapter));
  }

  window.addEventListener(
    "scroll",
    () => {
      backToTop?.classList.toggle("visible", window.scrollY > 700);
    },
    { passive: true }
  );
})();
