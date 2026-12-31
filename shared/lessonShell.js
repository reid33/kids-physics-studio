/* 教学栏只呈现传入的状态。切换步骤、切换器材均不修改两枚开关。 */
(function (exports) {
  'use strict';

  function create({ steps, theory = [], handlers, onStep, onHints, onCollapse, beforeOpen, onDrawerChange, root = document }) {
    const $ = id => root.getElementById(id);
    const drawer = $('parentDrawer');
    const tabs = steps.map((step, index) => {
      const tab = root.createElement('button');
      tab.dataset.stepIndex = index;
      const number = root.createElement('b');
      number.textContent = index + 1;
      tab.append(number, step.shortTitle);
      tab.onclick = () => onStep(index);
      return tab;
    });
    $('stepTabs').replaceChildren(...tabs);
    let current;
    let buttons = [];

    function switches({ hintsEnabled, collapsed }) {
      $('btnToggleHints').setAttribute('aria-pressed', String(hintsEnabled));
      $('btnCollapseGuide').setAttribute('aria-expanded', String(!collapsed));
      $('btnCollapseGuide').textContent = collapsed ? '展开讲解' : '收起讲解';
      $('lessonBody').hidden = collapsed;
    }
    $('btnToggleHints').onclick = () => onHints($('btnToggleHints').getAttribute('aria-pressed') !== 'true');
    $('btnCollapseGuide').onclick = () => onCollapse(!$('lessonBody').hidden);

    function feedback(text, context) {
      $('lessonFeedback').textContent = text;
      $('lessonFeedback').hidden = !text;
      $('lessonPrompt').hidden = !!text;
      for (const { button, action } of buttons) {
        if (action.pressed) button.setAttribute('aria-pressed', String(action.pressed(context)));
        button.disabled = !!action.disabled?.(context);
      }
    }

    function render({ step, index, context, headline = step.headline, prompt = step.childPrompt }) {
      current = { step, index };
      tabs.forEach((tab, i) => {
        if (i === index) tab.setAttribute('aria-current', 'step');
        else tab.removeAttribute('aria-current');
      });
      switches(context);
      $('lessonHeadline').textContent = headline;
      $('lessonPrompt').textContent = prompt;
      buttons = [];
      for (const action of step.actions || []) {
        if (action.when && !action.when(context)) continue;
        const button = root.createElement('button');
        button.textContent = action.label;
        button.className = action.className || '';
        if (action.id) button.id = action.id;
        Object.assign(button.dataset, action.data);
        button.onclick = () => handlers[action.type](action);
        buttons.push({ button, action });
      }
      $('stepActions').replaceChildren(...buttons.map(entry => entry.button));
      feedback('', context);
    }

    $('btnParentGuide').onclick = () => {
      beforeOpen?.();
      const { step, index } = current;
      $('parentStepTitle').textContent = index >= 0 ? `第 ${index + 1} 步 · ${step.shortTitle}` : step.shortTitle;
      const sections = [['本步教学目标', step.goal], ['先听听孩子怎么说', step.question],
        ['这一步的物理', step.principle], ['7 岁常见误区', step.misconception], ...theory];
      $('parentDrawerContent').replaceChildren(...sections.map(([title, text]) => {
        const section = root.createElement('section');
        const h = root.createElement('h3');
        h.textContent = title;
        const p = root.createElement('p');
        p.textContent = text;
        section.append(h, p);
        return section;
      }));
      drawer.showModal();
      drawer.scrollTop = 0;
      $('btnParentGuide').setAttribute('aria-expanded', 'true');
      onDrawerChange?.(true);
    };
    $('btnCloseParent').onclick = () => drawer.close();
    drawer.onclose = () => {
      $('btnParentGuide').setAttribute('aria-expanded', 'false');
      onDrawerChange?.(false);
    };
    drawer.onclick = event => {
      if (event.target === drawer && event.clientX < drawer.getBoundingClientRect().left) drawer.close();
    };
    return { render, switches, feedback };
  }

  exports.create = create;
  if (typeof window !== 'undefined') window.LabLessonShell = exports;
})(typeof module !== 'undefined' && module.exports ? module.exports : {});
