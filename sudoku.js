(() => {
  "use strict";

  const payload = window.SUDOKU_EXAMPLES || { examples: {} };
  const examplesByQuestion = payload.examples || {};
  const svgNamespace = "http://www.w3.org/2000/svg";

  const roleLabels = {
    pivot: "枢轴",
    wing: "翼端",
    endpoint: "链端",
    chain: "链身",
    target: "待判候选",
    fin: "鳍",
    base: "鱼基",
    "als-a": "ALS A",
    "als-b": "ALS B",
    group: "分组",
    assumption: "试假设"
  };

  const linkLabels = {
    strong: "强",
    weak: "弱",
    rcc: "RCC",
    group: "组",
    alternating: "交替",
    conflict: "冲突",
    "group-strong": "组强",
    "force-on": "ON",
    "force-off": "OFF",
    converge: "合取"
  };

  function element(tag, className, textValue) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (textValue !== undefined) node.textContent = textValue;
    return node;
  }

  function button(className, textValue, action) {
    const node = element("button", className, textValue);
    node.type = "button";
    if (action) node.dataset.labAction = action;
    return node;
  }

  function keySet(values) {
    return new Set(Array.isArray(values) ? values : []);
  }

  function candidateParts(key) {
    const match = /^r([1-9])c([1-9])d([1-9])$/.exec(key);
    if (!match) return null;
    return {
      row: Number(match[1]),
      column: Number(match[2]),
      digit: Number(match[3])
    };
  }

  function cellParts(key) {
    const match = /^r([1-9])c([1-9])$/.exec(key);
    if (!match) return null;
    return {
      row: Number(match[1]),
      column: Number(match[2])
    };
  }

  class SudokuLab {
    constructor(root, examples) {
      this.root = root;
      this.examples = examples;
      this.exampleIndex = 0;
      this.mode = "eliminate";
      this.eliminated = new Set();
      this.placed = new Set();
      this.stepIndex = -1;
      this.showStructure = false;
      this.revealed = false;
      this.resizeObserver = null;
      this.root.addEventListener("click", (event) => this.handleClick(event));
      this.render();
    }

    get example() {
      return this.examples[this.exampleIndex];
    }

    get expectedEliminations() {
      return keySet((this.example.expected || {}).eliminate);
    }

    get expectedPlacements() {
      return keySet((this.example.expected || {}).place);
    }

    resetState() {
      this.mode = "eliminate";
      this.eliminated = new Set();
      this.placed = new Set();
      this.stepIndex = -1;
      this.showStructure = false;
      this.revealed = false;
    }

    render() {
      if (this.resizeObserver) this.resizeObserver.disconnect();
      this.root.replaceChildren();
      this.root.classList.add("sudoku-lab--ready");

      const shell = element("section", "sudoku-workbench");
      const header = element("header", "sudoku-lab-header");
      const headingWrap = element("div", "sudoku-lab-heading");
      headingWrap.append(
        element("span", "sudoku-lab-kicker", "互动局部候选盘"),
        element("h4", "", this.example.title),
        element("p", "", this.example.description)
      );
      header.append(headingWrap);

      if (this.examples.length > 1) {
        const tabs = element("div", "sudoku-example-tabs");
        tabs.setAttribute("role", "tablist");
        this.examples.forEach((example, index) => {
          const tab = button(
            "sudoku-example-tab" + (index === this.exampleIndex ? " active" : ""),
            "算例 " + (index + 1),
            "example"
          );
          tab.dataset.exampleIndex = String(index);
          tab.setAttribute("role", "tab");
          tab.setAttribute("aria-selected", String(index === this.exampleIndex));
          tab.title = example.title;
          tabs.append(tab);
        });
        header.append(tabs);
      }

      const notice = element(
        "p",
        "sudoku-local-note",
        "局部候选图：只显示本技巧涉及的候选；空白格与未显示数字不代表候选不存在。"
      );

      const stage = element("div", "sudoku-stage");
      const boardFrame = this.buildBoard();
      const panel = this.buildPanel();
      stage.append(boardFrame, panel);
      shell.append(header, notice, stage);
      this.root.append(shell);

      this.syncModeButtons();
      this.syncCandidates();
      this.updateStep();
      this.updateStructureButton();

      if ("ResizeObserver" in window) {
        this.resizeObserver = new ResizeObserver(() => this.drawLinks());
        this.resizeObserver.observe(this.boardWrap);
      }
      window.requestAnimationFrame(() => this.drawLinks());
    }

    buildBoard() {
      const frame = element("div", "sudoku-board-frame");
      const corner = element("div", "sudoku-axis-corner", "");
      const columnAxis = element("div", "sudoku-axis sudoku-axis-columns");
      const rowAxis = element("div", "sudoku-axis sudoku-axis-rows");
      for (let index = 1; index <= 9; index += 1) {
        columnAxis.append(element("span", "", "c" + index));
        rowAxis.append(element("span", "", "r" + index));
      }

      this.boardWrap = element("div", "sudoku-board-wrap");
      this.board = element("div", "sudoku-board");
      this.board.setAttribute("role", "grid");
      this.board.setAttribute("aria-label", this.example.title + " 的局部候选盘");

      const cells = this.example.cells || {};
      const expectedTargets = new Set([
        ...this.expectedEliminations,
        ...this.expectedPlacements
      ]);
      const candidateRoles = this.example.candidateRoles || {};

      for (let row = 1; row <= 9; row += 1) {
        for (let column = 1; column <= 9; column += 1) {
          const cellKey = "r" + row + "c" + column;
          const cellData = cells[cellKey] || {};
          const cell = element("div", "sudoku-cell");
          cell.dataset.cellKey = cellKey;
          cell.setAttribute("role", "gridcell");
          cell.setAttribute("aria-label", cellKey);

          if (column === 3 || column === 6) cell.classList.add("box-right");
          if (row === 3 || row === 6) cell.classList.add("box-bottom");
          if (cellData.role) cell.classList.add("role-" + cellData.role);
          if (cellData.exact) cell.classList.add("is-exact");

          if (cellData.label) {
            const label = element("span", "sudoku-cell-label", cellData.label);
            label.setAttribute("aria-hidden", "true");
            cell.append(label);
          }

          const candidateGrid = element("div", "sudoku-candidates");
          const candidates = new Set(cellData.candidates || []);
          for (let digit = 1; digit <= 9; digit += 1) {
            if (!candidates.has(digit)) {
              candidateGrid.append(element("span", "candidate-slot", ""));
              continue;
            }
            const candidateKey = cellKey + "d" + digit;
            const candidate = button("sudoku-candidate", String(digit), "");
            candidate.dataset.candidateKey = candidateKey;
            candidate.title = cellKey + " 的候选 " + digit;
            candidate.setAttribute("aria-label", cellKey + " 候选 " + digit);
            candidate.setAttribute("aria-pressed", "false");

            let candidateRole = candidateRoles[candidateKey] || "";
            if (expectedTargets.has(candidateKey)) candidateRole = "target";
            if (candidateRole) {
              candidate.dataset.role = candidateRole;
              candidate.classList.add("candidate-role-" + candidateRole);
            }
            candidateGrid.append(candidate);
          }
          cell.append(candidateGrid);
          this.board.append(cell);
        }
      }

      this.overlay = document.createElementNS(svgNamespace, "svg");
      this.overlay.classList.add("sudoku-links");
      this.overlay.setAttribute("aria-hidden", "true");
      this.boardWrap.append(this.board, this.overlay);
      this.buildGroupAnchors();
      frame.append(corner, columnAxis, rowAxis, this.boardWrap);
      return frame;
    }

    buildGroupAnchors() {
      const groups = this.example.groups || {};
      Object.entries(groups).forEach(([groupKey, group]) => {
        const members = Array.isArray(group.members) ? group.members : [];
        const points = members
          .map((key) => candidateParts(key) || cellParts(key))
          .filter(Boolean);
        if (!points.length) return;
        const row =
          points.reduce((total, point) => total + point.row, 0) / points.length;
        const column =
          points.reduce((total, point) => total + point.column, 0) / points.length;
        const marker = element(
          "span",
          "sudoku-group-anchor",
          group.label || groupKey
        );
        marker.dataset.groupKey = "group:" + groupKey;
        marker.style.left = ((column - 0.5) / 9) * 100 + "%";
        marker.style.top = ((row - 0.5) / 9) * 100 + "%";
        marker.title = (group.label || groupKey) + "：复合分组节点";
        this.boardWrap.append(marker);
      });
    }

    buildPanel() {
      const panel = element("aside", "sudoku-control-panel");

      const modeField = element("div", "sudoku-control-block");
      modeField.append(element("div", "sudoku-control-label", "我的操作"));
      const modes = element("div", "sudoku-mode-switch");
      const eliminateButton = button("sudoku-mode-button", "删数", "mode");
      eliminateButton.dataset.mode = "eliminate";
      eliminateButton.setAttribute("aria-pressed", "true");
      const placeButton = button("sudoku-mode-button", "置真", "mode");
      placeButton.dataset.mode = "place";
      placeButton.setAttribute("aria-pressed", "false");
      modes.append(eliminateButton, placeButton);
      const modeHelp = element(
        "p",
        "sudoku-mode-help",
        "选择模式后，直接点击盘中的候选数字。再次点击可撤销。"
      );
      modeField.append(modes, modeHelp);

      const legend = this.buildLegend();

      const stepBlock = element("div", "sudoku-step-block");
      const stepHeader = element("div", "sudoku-step-header");
      this.stepCounter = element("span", "sudoku-step-counter", "独立思考");
      const stepNavigation = element("div", "sudoku-step-navigation");
      const previous = button("sudoku-mini-button", "上一步", "previous-step");
      const next = button("sudoku-mini-button", "提示一步", "next-step");
      stepNavigation.append(previous, next);
      stepHeader.append(this.stepCounter, stepNavigation);
      this.stepText = element(
        "p",
        "sudoku-step-text",
        "先不看结构线：找出强关系、弱关系与可能的共同可见目标。"
      );
      stepBlock.append(stepHeader, this.stepText);

      this.conclusion = element("div", "sudoku-conclusion");
      this.conclusion.hidden = true;
      this.conclusion.append(
        element("span", "sudoku-control-label", "结论"),
        element("p", "", this.example.conclusion || "")
      );

      const actions = element("div", "sudoku-lab-actions");
      actions.append(
        button("button button-primary", "检查操作", "check"),
        button("button button-quiet", "显示结构", "toggle-structure"),
        button("button button-quiet", "揭示结论", "reveal"),
        button("button button-quiet", "重置盘面", "reset")
      );

      this.feedback = element("div", "sudoku-feedback");
      this.feedback.setAttribute("role", "status");
      this.feedback.setAttribute("aria-live", "polite");
      this.feedback.textContent = "尚未检查。";

      panel.append(modeField, legend, stepBlock, this.conclusion, actions, this.feedback);
      return panel;
    }

    buildLegend() {
      const block = element("div", "sudoku-legend");
      block.append(element("div", "sudoku-control-label", "图例"));
      const roles = new Set();
      Object.values(this.example.cells || {}).forEach((cell) => {
        if (cell.role) roles.add(cell.role);
      });
      roles.add("target");

      const roleList = element("div", "sudoku-role-list");
      roles.forEach((role) => {
        if (!roleLabels[role]) return;
        const item = element("span", "sudoku-role-item");
        item.append(
          element("i", "role-swatch role-" + role, ""),
          document.createTextNode(roleLabels[role])
        );
        roleList.append(item);
      });

      const linkList = element("div", "sudoku-link-legend");
      const strong = element("span", "sudoku-link-key");
      strong.append(element("i", "link-sample strong", ""), document.createTextNode("强链接"));
      const weak = element("span", "sudoku-link-key");
      weak.append(element("i", "link-sample weak", ""), document.createTextNode("弱链接"));
      linkList.append(strong, weak);
      block.append(roleList, linkList);
      return block;
    }

    handleClick(event) {
      const candidate = event.target.closest("[data-candidate-key]");
      if (candidate && this.root.contains(candidate)) {
        this.toggleCandidate(candidate.dataset.candidateKey);
        return;
      }

      const actionTarget = event.target.closest("[data-lab-action]");
      if (!actionTarget || !this.root.contains(actionTarget)) return;
      const action = actionTarget.dataset.labAction;

      if (action === "example") {
        const index = Number(actionTarget.dataset.exampleIndex);
        if (!Number.isInteger(index) || index === this.exampleIndex) return;
        this.exampleIndex = index;
        this.resetState();
        this.render();
      } else if (action === "mode") {
        this.mode = actionTarget.dataset.mode === "place" ? "place" : "eliminate";
        this.syncModeButtons();
      } else if (action === "check") {
        this.check();
      } else if (action === "previous-step") {
        this.stepIndex = Math.max(-1, this.stepIndex - 1);
        this.updateStep();
      } else if (action === "next-step") {
        const last = (this.example.steps || []).length - 1;
        this.stepIndex = Math.min(last, this.stepIndex + 1);
        if (this.stepIndex >= 0) this.showStructure = true;
        this.updateStep();
        this.updateStructureButton();
      } else if (action === "toggle-structure") {
        this.showStructure = !this.showStructure;
        this.updateStructureButton();
        this.drawLinks();
      } else if (action === "reveal") {
        this.revealed = !this.revealed;
        this.conclusion.hidden = !this.revealed;
        actionTarget.textContent = this.revealed ? "隐藏结论" : "揭示结论";
        this.syncCandidates();
      } else if (action === "reset") {
        this.resetState();
        this.syncModeButtons();
        this.syncCandidates();
        this.updateStep();
        this.updateStructureButton();
        this.conclusion.hidden = true;
        const revealButton = this.root.querySelector('[data-lab-action="reveal"]');
        if (revealButton) revealButton.textContent = "揭示结论";
        this.feedback.textContent = "已重置；可以重新推导。";
        this.feedback.dataset.tone = "";
      }
    }

    toggleCandidate(key) {
      if (this.mode === "place") {
        if (this.placed.has(key)) {
          this.placed.delete(key);
        } else {
          this.placed.add(key);
          this.eliminated.delete(key);
        }
      } else if (this.eliminated.has(key)) {
        this.eliminated.delete(key);
      } else {
        this.eliminated.add(key);
        this.placed.delete(key);
      }
      this.revealed = false;
      this.conclusion.hidden = true;
      const revealButton = this.root.querySelector('[data-lab-action="reveal"]');
      if (revealButton) revealButton.textContent = "揭示结论";
      this.clearCheckMarks();
      this.syncCandidates();
      this.feedback.textContent = "已记录操作，完成后点击“检查操作”。";
      this.feedback.dataset.tone = "";
    }

    syncModeButtons() {
      this.root.querySelectorAll('[data-lab-action="mode"]').forEach((node) => {
        const active = node.dataset.mode === this.mode;
        node.classList.toggle("active", active);
        node.setAttribute("aria-pressed", String(active));
      });
    }

    syncCandidates() {
      const expectedTargets = new Set([
        ...this.expectedEliminations,
        ...this.expectedPlacements
      ]);
      this.root.querySelectorAll("[data-candidate-key]").forEach((node) => {
        const key = node.dataset.candidateKey;
        const eliminated = this.eliminated.has(key);
        const placed = this.placed.has(key);
        node.classList.toggle("user-eliminated", eliminated);
        node.classList.toggle("user-placed", placed);
        node.classList.toggle(
          "is-revealed-answer",
          this.revealed && expectedTargets.has(key)
        );
        node.setAttribute("aria-pressed", String(eliminated || placed));
      });
    }

    clearCheckMarks() {
      this.root.querySelectorAll("[data-candidate-key]").forEach((node) => {
        node.classList.remove("is-correct", "is-wrong", "is-missing");
      });
    }

    check() {
      this.clearCheckMarks();
      const expectedEliminations = this.expectedEliminations;
      const expectedPlacements = this.expectedPlacements;
      const expectedCount = expectedEliminations.size + expectedPlacements.size;
      let correct = 0;
      let wrong = 0;
      let missing = 0;

      this.eliminated.forEach((key) => {
        const node = this.findAnchor(key);
        const isCorrect = expectedEliminations.has(key);
        if (node) node.classList.add(isCorrect ? "is-correct" : "is-wrong");
        if (isCorrect) correct += 1;
        else wrong += 1;
      });
      this.placed.forEach((key) => {
        const node = this.findAnchor(key);
        const isCorrect = expectedPlacements.has(key);
        if (node) node.classList.add(isCorrect ? "is-correct" : "is-wrong");
        if (isCorrect) correct += 1;
        else wrong += 1;
      });

      if (expectedCount === 0) {
        if (correct === 0 && wrong === 0) {
          this.feedback.textContent =
            "本题重点是识别结构边界；没有预设的无条件删数或置真。";
          this.feedback.dataset.tone = "neutral";
        } else {
          this.feedback.textContent =
            "这里没有可由当前结构直接执行的无条件操作；请检查强弱关系的方向与量词。";
          this.feedback.dataset.tone = "error";
        }
        return;
      }

      expectedEliminations.forEach((key) => {
        if (this.eliminated.has(key)) return;
        const node = this.findAnchor(key);
        if (node) node.classList.add("is-missing");
        missing += 1;
      });
      expectedPlacements.forEach((key) => {
        if (this.placed.has(key)) return;
        const node = this.findAnchor(key);
        if (node) node.classList.add("is-missing");
        missing += 1;
      });

      if (wrong === 0 && missing === 0 && correct === expectedCount) {
        this.feedback.textContent = "完全正确。你的删数与置真都和逻辑结论一致。";
        this.feedback.dataset.tone = "success";
      } else if (correct === 0 && wrong === 0) {
        this.feedback.textContent = "还没有作答。先选择“删数”或“置真”，再点击候选。";
        this.feedback.dataset.tone = "neutral";
      } else {
        const fragments = [];
        if (correct) fragments.push("正确 " + correct + " 项");
        if (missing) fragments.push("漏掉 " + missing + " 项");
        if (wrong) fragments.push("多做或做错 " + wrong + " 项");
        this.feedback.textContent = fragments.join("，") + "。虚线闪烁处是尚未处理的目标。";
        this.feedback.dataset.tone = wrong ? "error" : "partial";
      }
    }

    updateStep() {
      const steps = this.example.steps || [];
      const previous = this.root.querySelector('[data-lab-action="previous-step"]');
      const next = this.root.querySelector('[data-lab-action="next-step"]');
      if (previous) previous.disabled = this.stepIndex < 0;
      if (next) {
        next.disabled = this.stepIndex >= steps.length - 1;
        next.textContent = this.stepIndex < 0 ? "提示一步" : "下一步";
      }

      if (this.stepIndex < 0 || !steps[this.stepIndex]) {
        this.stepCounter.textContent = "独立思考";
        this.stepText.textContent =
          "先不看结构线：找出强关系、弱关系与可能的共同可见目标。";
      } else {
        this.stepCounter.textContent =
          "证明 " + (this.stepIndex + 1) + " / " + steps.length;
        this.stepText.textContent = steps[this.stepIndex].text;
      }
      this.applyHighlights();
      this.drawLinks();
    }

    applyHighlights() {
      this.root.querySelectorAll(".is-step-highlight").forEach((node) => {
        node.classList.remove("is-step-highlight");
      });
      const step = (this.example.steps || [])[this.stepIndex];
      if (!step) return;
      (step.highlights || []).forEach((key) => {
        const node = this.findAnchor(key);
        if (node) node.classList.add("is-step-highlight");
      });
    }

    updateStructureButton() {
      const node = this.root.querySelector('[data-lab-action="toggle-structure"]');
      if (!node) return;
      node.textContent = this.showStructure ? "隐藏结构" : "显示结构";
      node.setAttribute("aria-pressed", String(this.showStructure));
    }

    findAnchor(key) {
      if (key.indexOf("group:") === 0) {
        return this.root.querySelector('[data-group-key="' + key + '"]');
      }
      const candidate = candidateParts(key);
      if (candidate) {
        return this.root.querySelector('[data-candidate-key="' + key + '"]');
      }
      const cell = cellParts(key);
      if (cell) {
        return this.root.querySelector('[data-cell-key="' + key + '"]');
      }
      return null;
    }

    drawLinks() {
      if (!this.overlay || !this.boardWrap) return;
      this.overlay.replaceChildren();
      if (!this.showStructure) {
        this.overlay.hidden = true;
        return;
      }
      this.overlay.hidden = false;

      const wrapBounds = this.boardWrap.getBoundingClientRect();
      if (!wrapBounds.width || !wrapBounds.height) return;
      this.overlay.setAttribute("viewBox", "0 0 " + wrapBounds.width + " " + wrapBounds.height);

      const step = (this.example.steps || [])[this.stepIndex];
      const activeLinks = new Set(step && Array.isArray(step.links) ? step.links : []);
      const hasActiveSubset = Boolean(step && activeLinks.size);

      const directedTypes = ["force-on", "force-off", "converge"];
      const markerColors = {
        "force-on": "#3f7fbd",
        "force-off": "#9b5eb5",
        converge: "#ad6c2b"
      };
      const defs = document.createElementNS(svgNamespace, "defs");
      directedTypes.forEach((type) => {
        const marker = document.createElementNS(svgNamespace, "marker");
        marker.setAttribute("id", "arrow-" + this.example.id + "-" + type);
        marker.setAttribute("markerWidth", "6");
        marker.setAttribute("markerHeight", "6");
        marker.setAttribute("refX", "5");
        marker.setAttribute("refY", "3");
        marker.setAttribute("orient", "auto");
        marker.setAttribute("markerUnits", "strokeWidth");
        const path = document.createElementNS(svgNamespace, "path");
        path.setAttribute("d", "M 0 0 L 6 3 L 0 6 z");
        path.setAttribute("fill", markerColors[type]);
        marker.append(path);
        defs.append(marker);
      });
      this.overlay.append(defs);

      (this.example.links || []).forEach((link, index) => {
        const from = this.findAnchor(link.from);
        const to = this.findAnchor(link.to);
        if (!from || !to) return;
        const fromBounds = from.getBoundingClientRect();
        const toBounds = to.getBoundingClientRect();
        const x1 = fromBounds.left + fromBounds.width / 2 - wrapBounds.left;
        const y1 = fromBounds.top + fromBounds.height / 2 - wrapBounds.top;
        const x2 = toBounds.left + toBounds.width / 2 - wrapBounds.left;
        const y2 = toBounds.top + toBounds.height / 2 - wrapBounds.top;

        const line = document.createElementNS(svgNamespace, "line");
        line.setAttribute("x1", String(x1));
        line.setAttribute("y1", String(y1));
        line.setAttribute("x2", String(x2));
        line.setAttribute("y2", String(y2));
        line.classList.add("sudoku-link", "link-" + (link.type || "weak"));
        if (link.branch) line.classList.add("branch-" + link.branch);
        if (link.directed && directedTypes.includes(link.type)) {
          line.setAttribute(
            "marker-end",
            "url(#arrow-" + this.example.id + "-" + link.type + ")"
          );
        }
        if (hasActiveSubset) {
          line.classList.add(activeLinks.has(index) ? "is-active" : "is-muted");
        }
        this.overlay.append(line);

        if (!hasActiveSubset || activeLinks.has(index)) {
          const label = document.createElementNS(svgNamespace, "text");
          label.setAttribute("x", String((x1 + x2) / 2));
          label.setAttribute("y", String((y1 + y2) / 2 - 4));
          label.classList.add("sudoku-link-label", "link-label-" + (link.type || "weak"));
          label.textContent = linkLabels[link.type] || "";
          this.overlay.append(label);
        }
      });
    }
  }

  document.querySelectorAll("[data-sudoku-question]").forEach((root) => {
    const questionId = root.dataset.sudokuQuestion;
    const examples = examplesByQuestion[questionId] || [];
    if (examples.length) new SudokuLab(root, examples);
  });
})();
