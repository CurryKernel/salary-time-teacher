'use strict';

(function () {
  const Calc = window.SalaryCalc;
  const Defaults = window.SalaryDefaults;
  const Schedule = window.SalarySchedule;

  const $ = (id) => document.getElementById(id);

  const ui = {
    widget: $('widget'),
    headerTitle: $('headerTitle'),
    mainView: $('mainView'),
    settingsView: $('settingsView'),
    dateLabel: $('dateLabel'),
    dayBadge: $('dayBadge'),
    todayAmount: $('todayAmount'),
    statusText: $('statusText'),
    pulse: $('pulse'),
    dayBar: $('dayBar'),
    dayPercent: $('dayPercent'),
    dayRange: $('dayRange'),
    monthTag: $('monthTag'),
    monthAmount: $('monthAmount'),
    monthSub: $('monthSub'),
    monthBar: $('monthBar'),
    weekTag: $('weekTag'),
    weekAmount: $('weekAmount'),
    weekSub: $('weekSub'),
    weekBar: $('weekBar'),
    rateInfo: $('rateInfo'),
    modeChip: $('modeChip'),
    pinBtn: $('pinBtn'),
    settingsBtn: $('settingsBtn'),
    hideBtn: $('hideBtn'),
    quitBtn: $('quitBtn'),
    doneBtn: $('doneBtn'),
    resetBtn: $('resetBtn'),
    baseSalary: $('baseSalary'),
    housingAllowance: $('housingAllowance'),
    classRate: $('classRate'),
    morningClasses: $('morningClasses'),
    afternoonClasses: $('afternoonClasses'),
    morningCoefficient: $('morningCoefficient'),
    afternoonCoefficient: $('afternoonCoefficient'),
    classHint: $('classHint'),
    semesterYear: $('semesterYear'),
    semesterTerm: $('semesterTerm'),
    semesterStart: $('semesterStart'),
    semesterEnd: $('semesterEnd'),
    week1Morning: $('week1Morning'),
    week1Afternoon: $('week1Afternoon'),
    week2Morning: $('week2Morning'),
    week2Afternoon: $('week2Afternoon'),
    week3Morning: $('week3Morning'),
    week3Afternoon: $('week3Afternoon'),
    week4Morning: $('week4Morning'),
    week4Afternoon: $('week4Afternoon'),
    week5Morning: $('week5Morning'),
    week5Afternoon: $('week5Afternoon'),
    semesterSaveBtn: $('semesterSaveBtn'),
    semesterImportBtn: $('semesterImportBtn'),
    semesterFileInput: $('semesterFileInput'),
    semesterList: $('semesterList'),
    semesterError: $('semesterError'),
    overrideDate: $('overrideDate'),
    overrideDay: $('overrideDay'),
    overrideMorning: $('overrideMorning'),
    overrideAfternoon: $('overrideAfternoon'),
    overrideNextWeek: $('overrideNextWeek'),
    overrideAddBtn: $('overrideAddBtn'),
    overrideList: $('overrideList'),
    overrideError: $('overrideError'),
    workStart: $('workStart'),
    workEnd: $('workEnd'),
    lunchStart: $('lunchStart'),
    lunchEnd: $('lunchEnd'),
    alwaysOnTop: $('alwaysOnTop'),
    openAtLogin: $('openAtLogin'),
    openAtLoginRow: $('openAtLoginRow'),
    currentVersion: $('currentVersion'),
    updateCheckBtn: $('updateCheckBtn'),
    autoUpdateCheck: $('autoUpdateCheck'),
    autoInstallUpdates: $('autoInstallUpdates'),
    updateStatus: $('updateStatus'),
    previewFixed: $('previewFixed'),
    previewClass: $('previewClass'),
    previewDay: $('previewDay'),
    previewMonth: $('previewMonth'),
    previewNote: $('previewNote')
  };

  const moneyFormatter = new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  let settings = Object.assign({}, Defaults.DEFAULT_SETTINGS);
  let computed = null;
  let packaged = false;
  let view = 'widget';
  let editingSemesterId = null;
  let appVersion = '';
  let updateInfo = null;
  let updateChecking = false;
  let autoUpdateTimer = null;
  let autoUpdateStartTimer = null;

  let pendingPatch = {};
  let pendingRefresh = false;
  let settingsGeneration = 0;
  let saveTimer = null;
  let tickTimer = null;

  init();

  async function init() {
    try {
      const state = await window.salary.getState();
      if (state && state.settings) settings = state.settings;
      packaged = !!(state && state.packaged);
      appVersion = (state && state.version) || '';
    } catch (error) {
      console.error('读取设置失败', error);
    }

    fillFormValues();
    bindEvents();

    computed = Calc.compute(new Date(), settings);
    render();
    updatePinButton();
    scheduleAutoUpdateCheck();

    clearInterval(tickTimer);
    tickTimer = setInterval(() => {
      computed = Calc.compute(new Date(), settings);
      render();
    }, 100);

    if (window.salary.onDebugView) {
      window.salary.onDebugView((target) => {
        if (target === 'settings') openSettings();
      });
    }
    if (window.salary.onSettingsUpdated) {
      window.salary.onSettingsUpdated((updated) => {
        if (!updated) return;
        settingsGeneration += 1;
        settings = updated;
        fillFormValues();
        updatePinButton();
        scheduleAutoUpdateCheck();
        computed = Calc.compute(new Date(), settings);
        render();
      });
    }
  }

  /* ----------------------------- 渲染 ----------------------------- */

  function render() {
    const c = computed;
    if (!c) return;

    ui.widget.classList.toggle('is-rest', c.dayType === 'rest');

    let badgeText = c.dayType === 'rest' ? '休息日' : '工作日';
    if (c.dayType !== 'rest' && c.isOverride) badgeText = '调课 · 工作日';
    if (c.dayType !== 'rest' && c.classSource === 'break') badgeText = '学期外';
    const badgeClass = c.dayType === 'rest' ? 'badge badge-rest' : 'badge';
    if (ui.dayBadge.className !== badgeClass) ui.dayBadge.className = badgeClass;
    setText(ui.dayBadge, badgeText);

    setText(ui.dateLabel, c.dateLabel);
    setText(ui.todayAmount, formatMoney(c.todayEarned));
    setText(ui.statusText, statusText(c));

    const pulseClass = 'pulse is-' + c.phase;
    if (ui.pulse.className !== pulseClass) ui.pulse.className = pulseClass;

    ui.dayBar.style.width = (c.fraction * 100).toFixed(3) + '%';
    setText(ui.dayPercent, formatPercent(c.fraction));
    setText(ui.dayRange, workRangeText());

    setText(ui.monthTag, c.monthLabel + ' · ' + c.effectiveWorkdays + '天');
    setText(ui.monthAmount, '¥' + formatMoney(c.monthly));
    setText(ui.monthSub, '预计 ¥' + formatMoney(c.monthProjected));
    ui.monthBar.style.width = (c.monthPercent * 100).toFixed(2) + '%';

    setText(ui.weekTag, c.weekRangeLabel);
    setText(ui.weekAmount, '¥' + formatMoney(c.weekly));
    setText(ui.weekSub, '预计 ¥' + formatMoney(c.weekProjected));
    ui.weekBar.style.width = (c.weekPercent * 100).toFixed(2) + '%';

    setText(ui.rateInfo, '日薪 ¥' + formatMoney(c.dayAmount) + ' · 课时费 ¥' + formatMoney(c.classDaily));
    setText(ui.modeChip, '今日 ' + c.totalClasses + ' 节');
    if (ui.modeChip) {
      ui.modeChip.title = c.classSourceLabel +
        '（上午 ' + c.morningClasses + ' 节，下午 ' + c.afternoonClasses + ' 节）';
    }

    updateDerivedUI(c);
  }

  function statusText(c) {
    const countdown = formatCountdown(c.countdownSeconds);
    switch (c.phase) {
      case 'before':
        return '距上班 ' + countdown;
      case 'morning':
        return '上午工作中 · 距午休 ' + countdown;
      case 'lunch':
        return '午休中 · 还有 ' + countdown;
      case 'afternoon':
        return '下午工作中 · 距下班 ' + countdown;
      case 'after':
        return '今日已下班 · 明天继续';
      default:
        return '休息日 · 好好休息';
    }
  }

  function workRangeText() {
    const period = Calc.workPeriod(settings);
    let text = settings.workStart + ' – ' + settings.workEnd;
    const lunch = formatDuration(period.lunchSeconds);
    if (lunch) text += ' · 午休 ' + lunch;
    return text;
  }

  function updateDerivedUI(c) {
    if (!c) return;
    if (ui.openAtLoginRow) ui.openAtLoginRow.hidden = !packaged;

    setText(ui.classHint,
      '今日 ' + c.totalClasses + ' 节课 · 课时费 ¥' + formatMoney(c.classDaily) +
      '（上午 ' + c.morningClasses + ' 节 × ' + trimNumber(c.morningCoefficient) +
      ' + 下午 ' + c.afternoonClasses + ' 节 × ' + trimNumber(c.afternoonCoefficient) +
      '）· ' + c.classSourceLabel);

    setText(ui.previewFixed, '¥' + formatMoney(c.fixedDaily));
    setText(ui.previewClass, '¥' + formatMoney(c.classDaily));
    setText(ui.previewDay, '¥' + formatMoney(c.dayAmount));
    setText(ui.previewMonth, '¥' + formatMoney(c.monthProjected));

    const days = c.effectiveWorkdays;
    setText(ui.previewNote,
      '本月 ' + days + ' 个工作日（双休）。固定日薪 = (基本工资 + 房补) ÷ ' + days +
      '；课时费按每天实际课表计算，当前来源：' + c.classSourceLabel + '。');
    setText(ui.currentVersion, appVersion ? 'v' + appVersion : '');
  }

  /* ----------------------------- 表单 ----------------------------- */

  function fillFormValues(force) {
    const setValue = (input, value) => {
      if (force || document.activeElement !== input) input.value = value;
    };

    setValue(ui.baseSalary, trimNumber(settings.baseSalary));
    setValue(ui.housingAllowance, trimNumber(settings.housingAllowance));
    setValue(ui.classRate, trimNumber(settings.classRate));
    setValue(ui.morningClasses, String(settings.morningClasses));
    setValue(ui.afternoonClasses, String(settings.afternoonClasses));
    setValue(ui.morningCoefficient, trimNumber(settings.morningCoefficient));
    setValue(ui.afternoonCoefficient, trimNumber(settings.afternoonCoefficient));
    setValue(ui.workStart, settings.workStart);
    setValue(ui.workEnd, settings.workEnd);
    setValue(ui.lunchStart, settings.lunchStart);
    setValue(ui.lunchEnd, settings.lunchEnd);

    ui.alwaysOnTop.checked = !!settings.alwaysOnTop;
    ui.openAtLogin.checked = !!settings.openAtLogin;
    ui.autoUpdateCheck.checked = settings.autoUpdateCheck !== false;
    ui.autoInstallUpdates.checked = settings.autoInstallUpdates !== false;
    setText(ui.currentVersion, appVersion ? 'v' + appVersion : '');

    fillSemesterForm(force);
    fillOverrideForm(force);
    renderSemesterList();
    renderOverrideList();
  }

  function fillSemesterForm(force) {
    if (editingSemesterId) return;
    const now = new Date();
    const active = Calc.semesterForDate(now, settings);
    if (active && (force || !ui.semesterStart.value)) {
      ui.semesterYear.value = String(active.year);
      ui.semesterTerm.value = String(active.term);
      ui.semesterStart.value = active.startDate;
      ui.semesterEnd.value = active.endDate;
      for (let weekday = 1; weekday <= 5; weekday++) {
        const week = active.week[weekday] || { morning: 0, afternoon: 0 };
        ui['week' + weekday + 'Morning'].value = String(week.morning);
        ui['week' + weekday + 'Afternoon'].value = String(week.afternoon);
      }
      return;
    }
    const defaultTerm = now.getMonth() >= 7 || now.getMonth() === 0 ? 1 : 2;
    const setValue = (input, value) => {
      if (!input) return;
      if (force || document.activeElement !== input) input.value = value;
    };
    if (force || !ui.semesterYear.value) ui.semesterYear.value = String(now.getFullYear());
    if (force || !ui.semesterTerm.value) ui.semesterTerm.value = String(defaultTerm);
    if (force) {
      ui.semesterStart.value = '';
      ui.semesterEnd.value = '';
    }
    const weekEmpty = !ui.week1Morning.value;
    if (force || weekEmpty) {
      for (let weekday = 1; weekday <= 5; weekday++) {
        setValue(ui['week' + weekday + 'Morning'], String(settings.morningClasses));
        setValue(ui['week' + weekday + 'Afternoon'], String(settings.afternoonClasses));
      }
    }
  }

  function fillOverrideForm(force) {
    const now = new Date();
    const setValue = (input, value) => {
      if (!input) return;
      if (force || document.activeElement !== input) input.value = value;
    };
    if (force || !ui.overrideDate.value) {
      ui.overrideDate.value = Calc.formatDateKey(now);
    }
    if (force) {
      ui.overrideDay.value = '';
      ui.overrideNextWeek.checked = false;
    }
    const current = computed || Calc.compute(now, settings);
    setValue(ui.overrideMorning, String(current.morningClasses));
    setValue(ui.overrideAfternoon, String(current.afternoonClasses));
  }

  function bindEvents() {
    ui.pinBtn.addEventListener('click', () => {
      commit({ alwaysOnTop: !settings.alwaysOnTop }, { refresh: true });
    });

    ui.settingsBtn.addEventListener('click', () => {
      if (view === 'settings') closeSettings();
      else openSettings();
    });

    ui.hideBtn.addEventListener('click', () => window.salary.hide());
    ui.quitBtn.addEventListener('click', quitApp);
    ui.doneBtn.addEventListener('click', closeSettings);
    ui.resetBtn.addEventListener('click', resetSettings);

    bindNumber('baseSalary', 'baseSalary', { min: 0, max: 1e9, integer: false });
    bindNumber('housingAllowance', 'housingAllowance', { min: 0, max: 1e9, integer: false });
    bindNumber('classRate', 'classRate', { min: 0, max: 10000, integer: false });
    bindNumber('morningClasses', 'morningClasses', { min: 0, max: 20, integer: true });
    bindNumber('afternoonClasses', 'afternoonClasses', { min: 0, max: 20, integer: true });
    bindNumber('morningCoefficient', 'morningCoefficient', { min: 0, max: 5, integer: false });
    bindNumber('afternoonCoefficient', 'afternoonCoefficient', { min: 0, max: 5, integer: false });

    bindTime('workStart', 'workStart');
    bindTime('workEnd', 'workEnd');
    bindTime('lunchStart', 'lunchStart');
    bindTime('lunchEnd', 'lunchEnd');

    bindCheckbox('alwaysOnTop', 'alwaysOnTop');
    bindCheckbox('openAtLogin', 'openAtLogin');
    bindCheckbox('autoUpdateCheck', 'autoUpdateCheck');
    bindCheckbox('autoInstallUpdates', 'autoInstallUpdates');
    ui.autoUpdateCheck.addEventListener('change', scheduleAutoUpdateCheck);
    ui.updateCheckBtn.addEventListener('click', onUpdateButtonClick);
    bindSemesterEditors();
    bindWeekOverrides();

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && view === 'settings') closeSettings();
    });
  }

  function bindNumber(id, key, spec) {
    const input = ui[id];

    input.addEventListener('input', () => {
      const raw = input.value.trim();
      if (raw === '') return;
      const n = Number(raw);
      if (!Number.isFinite(n)) return;
      const value = spec.integer ? Math.floor(n) : n;
      if (value < spec.min || value > spec.max) return;
      commit({ [key]: value });
    });

    input.addEventListener('blur', () => {
      const raw = input.value.trim();
      if (raw === '') {
        input.value = trimNumber(settings[key]);
        return;
      }
      const n = Number(raw);
      let value = Number.isFinite(n) ? n : settings[key];
      if (spec.integer) value = Math.floor(value);
      value = Math.min(spec.max, Math.max(spec.min, value));
      input.value = trimNumber(value);
      commit({ [key]: value });
    });
  }

  function bindTime(id, key) {
    const input = ui[id];

    const orderIsValid = (value) => {
      if (key === 'workStart') return toSeconds(value) < toSeconds(settings.workEnd);
      if (key === 'workEnd') return toSeconds(value) > toSeconds(settings.workStart);
      if (key === 'lunchStart') return toSeconds(value) <= toSeconds(settings.lunchEnd);
      if (key === 'lunchEnd') return toSeconds(value) >= toSeconds(settings.lunchStart);
      return true;
    };

    // 输入小时时会出现 01:00 这类中间值，change 期间不能立刻回退，否则第二位数字输不进去。
    input.addEventListener('change', () => {
      const value = input.value;
      if (!/^\d{2}:\d{2}$/.test(value)) return;
      if (!orderIsValid(value)) return;
      if (value === settings[key]) return;
      commit({ [key]: value }, { refresh: true });
    });

    input.addEventListener('blur', () => {
      const value = input.value;
      if (!/^\d{2}:\d{2}$/.test(value) || !orderIsValid(value)) {
        input.value = settings[key];
        return;
      }
      if (value !== settings[key]) {
        commit({ [key]: value }, { refresh: true });
      }
    });
  }

  function bindCheckbox(id, key) {
    const input = ui[id];
    input.addEventListener('change', () => {
      commit({ [key]: input.checked }, { refresh: true });
    });
  }

  /* --------------------------- 学期课表 --------------------------- */

  function bindSemesterEditors() {
    ui.semesterSaveBtn.addEventListener('click', addSemester);
    ui.semesterImportBtn.addEventListener('click', () => ui.semesterFileInput.click());
    ui.semesterFileInput.addEventListener('change', importSemesterFile);
    ui.semesterList.addEventListener('click', onSemesterListClick);
    [ui.semesterYear, ui.semesterTerm, ui.semesterStart, ui.semesterEnd]
      .concat([1, 2, 3, 4, 5].map((d) => ui['week' + d + 'Morning']))
      .concat([1, 2, 3, 4, 5].map((d) => ui['week' + d + 'Afternoon']))
      .forEach((input) => input.addEventListener('input', clearSemesterError));
  }

  function readSemesterForm() {
    const year = Number(ui.semesterYear.value);
    const term = Number(ui.semesterTerm.value) === 2 ? 2 : 1;
    const start = Calc.parseDateKey(ui.semesterStart.value);
    const end = Calc.parseDateKey(ui.semesterEnd.value);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      showSemesterError('请填写有效的学年（2000–2100）');
      return null;
    }
    if (!start || !end) {
      showSemesterError('请填写开学日期和结束日期');
      return null;
    }
    if (start > end) {
      showSemesterError('结束日期不能早于开学日期');
      return null;
    }
    const week = {};
    for (let weekday = 1; weekday <= 5; weekday++) {
      const morning = Number(ui['week' + weekday + 'Morning'].value);
      const afternoon = Number(ui['week' + weekday + 'Afternoon'].value);
      if (!Number.isFinite(morning) || morning < 0 || morning > 20 ||
          !Number.isFinite(afternoon) || afternoon < 0 || afternoon > 20) {
        showSemesterError('周一至周五的上午 / 下午节数需为 0–20');
        return null;
      }
      week[weekday] = { morning: Math.floor(morning), afternoon: Math.floor(afternoon) };
    }
    return {
      id: editingSemesterId || year + '-' + term,
      year,
      term,
      startDate: Calc.formatDateKey(start),
      endDate: Calc.formatDateKey(end),
      week
    };
  }

  function addSemester() {
    clearSemesterError();
    const semester = readSemesterForm();
    if (!semester) return;
    const list = (settings.semesters || []).filter((item) =>
      item.id !== semester.id && !(item.year === semester.year && item.term === semester.term));
    list.push(semester);
    editingSemesterId = null;
    commit({ semesters: list }, { refresh: true });
    setText(ui.semesterError, '');
  }

  function onSemesterListClick(event) {
    const edit = event.target.closest('.semester-edit');
    if (edit) {
      loadSemester(edit.dataset.id);
      return;
    }
    const remove = event.target.closest('.semester-remove');
    if (!remove) return;
    const list = (settings.semesters || []).filter((item) => item.id !== remove.dataset.id);
    if (editingSemesterId === remove.dataset.id) editingSemesterId = null;
    commit({ semesters: list }, { refresh: true });
  }

  function loadSemester(id) {
    const semester = (settings.semesters || []).find((item) => item.id === id);
    if (!semester) return;
    editingSemesterId = id;
    ui.semesterYear.value = String(semester.year);
    ui.semesterTerm.value = String(semester.term);
    ui.semesterStart.value = semester.startDate;
    ui.semesterEnd.value = semester.endDate;
    for (let weekday = 1; weekday <= 5; weekday++) {
      const week = semester.week[weekday] || { morning: 0, afternoon: 0 };
      ui['week' + weekday + 'Morning'].value = String(week.morning);
      ui['week' + weekday + 'Afternoon'].value = String(week.afternoon);
    }
    clearSemesterError();
    if (ui.semesterYear.scrollIntoView) ui.semesterYear.scrollIntoView({ block: 'center' });
  }

  function renderSemesterList() {
    if (!ui.semesterList) return;
    ui.semesterList.textContent = '';
    const list = Array.isArray(settings.semesters) ? settings.semesters : [];
    if (list.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'schedule-empty';
      empty.textContent = '暂无学期课表，未配置时按上方默认上午 / 下午节数计算。';
      ui.semesterList.appendChild(empty);
      return;
    }
    list.forEach((semester) => {
      const row = document.createElement('li');
      row.className = 'schedule-item';
      const main = document.createElement('div');
      main.className = 'schedule-main';
      const title = document.createElement('span');
      title.className = 'schedule-title';
      title.textContent = semester.year + ' 第' + (semester.term === 2 ? '二' : '一') + '学期';
      const detail = document.createElement('span');
      detail.className = 'schedule-detail';
      const weekText = [1, 2, 3, 4, 5].map((d) => {
        const week = semester.week[d] || { morning: 0, afternoon: 0 };
        return '周' + '一二三四五'[d - 1] + ' ' + week.morning + '/' + week.afternoon;
      }).join(' · ');
      detail.textContent = semester.startDate + ' ~ ' + semester.endDate + ' · ' + weekText;
      detail.title = detail.textContent;
      main.appendChild(title);
      main.appendChild(detail);
      row.appendChild(main);

      const actions = document.createElement('div');
      actions.className = 'schedule-actions';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'mini-action semester-edit';
      edit.dataset.id = semester.id;
      edit.textContent = '编辑';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'mini-action danger semester-remove';
      remove.dataset.id = semester.id;
      remove.textContent = '删除';
      actions.appendChild(edit);
      actions.appendChild(remove);
      row.appendChild(actions);
      ui.semesterList.appendChild(row);
    });
  }

  async function importSemesterFile(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    clearSemesterError();
    try {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.json')) {
        importSemesterJson(text);
      } else {
        importSemesterCsv(text);
      }
    } catch (error) {
      showSemesterError('导入失败：' + (error && error.message ? error.message : '文件格式不正确'));
    }
  }

  function formSemesterMeta() {
    const year = Number(ui.semesterYear.value);
    const term = Number(ui.semesterTerm.value) === 2 ? 2 : 1;
    const start = Calc.parseDateKey(ui.semesterStart.value);
    const end = Calc.parseDateKey(ui.semesterEnd.value);
    if (!Number.isInteger(year) || year < 2000 || year > 2100 || !start || !end || start > end) {
      return null;
    }
    return {
      year,
      term,
      startDate: Calc.formatDateKey(start),
      endDate: Calc.formatDateKey(end)
    };
  }

  function importSemesterJson(text) {
    const normalized = Schedule.parseJson(text, formSemesterMeta());
    const list = (settings.semesters || []).slice();
    for (const semester of normalized) {
      const index = list.findIndex((item) =>
        item.id === semester.id || (item.year === semester.year && item.term === semester.term));
      if (index >= 0) list[index] = semester;
      else list.push(semester);
    }
    editingSemesterId = null;
    commit({ semesters: list }, { refresh: true });
  }

  function importSemesterCsv(text) {
    const meta = formSemesterMeta();
    if (!meta) {
      showSemesterError('CSV 导入前请先填写有效的学年、学期、开学日期和结束日期');
      return;
    }
    const week = Schedule.parseCsv(text);
    const semester = Object.assign({}, meta, {
      id: editingSemesterId || meta.year + '-' + meta.term,
      week
    });
    const list = (settings.semesters || []).filter((item) =>
      item.id !== semester.id && !(item.year === semester.year && item.term === semester.term));
    list.push(semester);
    editingSemesterId = null;
    commit({ semesters: list }, { refresh: true });
  }

  function showSemesterError(message) {
    ui.semesterError.textContent = message;
    ui.semesterError.hidden = false;
  }

  function clearSemesterError() {
    ui.semesterError.hidden = true;
    ui.semesterError.textContent = '';
  }

  /* --------------------------- 临时调课 --------------------------- */

  function bindWeekOverrides() {
    ui.overrideAddBtn.addEventListener('click', addWeekOverride);
    ui.overrideList.addEventListener('click', onOverrideListClick);
    [ui.overrideDate, ui.overrideDay, ui.overrideMorning, ui.overrideAfternoon]
      .forEach((input) => input.addEventListener('input', clearOverrideError));
  }

  function addWeekOverride() {
    clearOverrideError();
    const date = Calc.parseDateKey(ui.overrideDate.value);
    if (!date) {
      showOverrideError('请选择本周任意一天');
      return;
    }
    const morning = Number(ui.overrideMorning.value);
    const afternoon = Number(ui.overrideAfternoon.value);
    if (!Number.isFinite(morning) || morning < 0 || morning > 20 ||
        !Number.isFinite(afternoon) || afternoon < 0 || afternoon > 20) {
      showOverrideError('上午 / 下午节数需为 0–20');
      return;
    }
    const dayValue = ui.overrideDay.value;
    const day = dayValue === '' ? null : Number(dayValue);
    const list = (settings.weekOverrides || []).slice();
    list.push({
      id: 'override-' + Date.now(),
      weekStart: Calc.formatDateKey(Calc.startOfWeekMonday(date)),
      day,
      morning: Math.floor(morning),
      afternoon: Math.floor(afternoon),
      applyNextWeek: !!ui.overrideNextWeek.checked
    });
    commit({ weekOverrides: list }, { refresh: true });
    ui.overrideNextWeek.checked = false;
  }

  function onOverrideListClick(event) {
    const button = event.target.closest('.override-remove');
    if (!button) return;
    const list = (settings.weekOverrides || []).filter((item) => item.id !== button.dataset.id);
    commit({ weekOverrides: list }, { refresh: true });
  }

  function renderOverrideList() {
    if (!ui.overrideList) return;
    ui.overrideList.textContent = '';
    const list = Array.isArray(settings.weekOverrides) ? settings.weekOverrides : [];
    if (list.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'schedule-empty';
      empty.textContent = '暂无临时调课';
      ui.overrideList.appendChild(empty);
      return;
    }
    const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    list.forEach((override) => {
      const row = document.createElement('li');
      row.className = 'schedule-item';
      const main = document.createElement('div');
      main.className = 'schedule-main';
      const title = document.createElement('span');
      title.className = 'schedule-title';
      const start = Calc.parseDateKey(override.weekStart);
      const end = start ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6) : null;
      title.textContent = override.weekStart + (end ? ' ~ ' + Calc.formatDateKey(end) : '') +
        ' · ' + (override.day == null ? '整周' : dayNames[override.day]);
      const detail = document.createElement('span');
      detail.className = 'schedule-detail';
      detail.textContent = '上午 ' + override.morning + ' 节 · 下午 ' + override.afternoon +
        ' 节' + (override.applyNextWeek ? ' · 同时影响下周' : '');
      main.appendChild(title);
      main.appendChild(detail);
      row.appendChild(main);

      const actions = document.createElement('div');
      actions.className = 'schedule-actions';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'mini-action danger override-remove';
      remove.dataset.id = override.id;
      remove.textContent = '删除';
      actions.appendChild(remove);
      row.appendChild(actions);
      ui.overrideList.appendChild(row);
    });
  }

  function showOverrideError(message) {
    ui.overrideError.textContent = message;
    ui.overrideError.hidden = false;
  }

  function clearOverrideError() {
    ui.overrideError.hidden = true;
    ui.overrideError.textContent = '';
  }

  async function quitApp() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (Object.keys(pendingPatch).length > 0) {
      try {
        await flushSave();
      } catch (error) {
        console.error('退出前保存设置失败', error);
      }
    }
    window.salary.quit();
  }

  async function resetSettings() {
    settingsGeneration += 1;
    clearTimeout(saveTimer);
    saveTimer = null;
    pendingPatch = {};
    pendingRefresh = false;
    editingSemesterId = null;
    try {
      settings = await window.salary.resetSettings();
      fillFormValues(true);
      updatePinButton();
      computed = Calc.compute(new Date(), settings);
      render();
    } catch (error) {
      console.error('恢复默认失败', error);
    }
  }

  /* ----------------------------- 存储 ----------------------------- */

  function commit(patch, options) {
    settings = Object.assign({}, settings, patch);
    Object.assign(pendingPatch, patch);
    if (options && options.refresh) pendingRefresh = true;

    updatePinButton();
    computed = Calc.compute(new Date(), settings);
    render();
    if (Object.prototype.hasOwnProperty.call(patch, 'semesters')) renderSemesterList();
    if (Object.prototype.hasOwnProperty.call(patch, 'weekOverrides')) renderOverrideList();
    scheduleSave();
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 350);
  }

  async function flushSave() {
    const generation = settingsGeneration;
    const patch = pendingPatch;
    const refresh = pendingRefresh;
    pendingPatch = {};
    pendingRefresh = false;

    try {
      const saved = await window.salary.saveSettings(patch);
      if (saved && generation === settingsGeneration) {
        settings = Object.assign({}, saved, pendingPatch);
        if (refresh && Object.keys(pendingPatch).length === 0) fillFormValues();
        updatePinButton();
        computed = Calc.compute(new Date(), settings);
        render();
      }
    } catch (error) {
      console.error('保存设置失败', error);
    }
  }

  function updatePinButton() {
    ui.pinBtn.classList.toggle('active', !!settings.alwaysOnTop);
    ui.pinBtn.title = settings.alwaysOnTop ? '已置顶（点击取消）' : '始终置顶';
    if (ui.alwaysOnTop.checked !== !!settings.alwaysOnTop) {
      ui.alwaysOnTop.checked = !!settings.alwaysOnTop;
    }
  }

  /* ----------------------------- 自动更新 ----------------------------- */

  function scheduleAutoUpdateCheck() {
    clearInterval(autoUpdateTimer);
    clearTimeout(autoUpdateStartTimer);
    autoUpdateTimer = null;
    autoUpdateStartTimer = null;
    if (settings.autoUpdateCheck === false) {
      setText(ui.updateStatus, '自动检查已关闭');
      return;
    }
    autoUpdateStartTimer = setTimeout(() => checkForUpdate(false), 5000);
    autoUpdateTimer = setInterval(() => checkForUpdate(false), 6 * 60 * 60 * 1000);
  }

  function onUpdateButtonClick() {
    if (updateInfo && updateInfo.hasUpdate) {
      installUpdate();
      return;
    }
    checkForUpdate(true);
  }

  async function checkForUpdate(manual) {
    if (updateChecking) return;
    updateChecking = true;
    if (manual) setText(ui.updateStatus, '正在检查 GitCode 代码与版本…');
    try {
      const result = await window.salary.checkUpdate();
      updateInfo = result;
      if (!result || result.error) {
        setText(ui.updateStatus, '检查更新失败：' + ((result && result.error) || '网络错误'));
        ui.updateCheckBtn.textContent = '检查更新';
        return;
      }
      if (!result.hasUpdate) {
        setText(ui.updateStatus, '已是最新版本 v' + result.current);
        ui.updateCheckBtn.textContent = '检查更新';
        return;
      }
      const label = result.latest ? 'v' + result.latest : 'GitCode 最新代码';
      if (!manual && settings.autoInstallUpdates !== false) {
        setText(ui.updateStatus, '发现 ' + label + '，正在自动更新…');
        await installUpdate();
      } else {
        setText(ui.updateStatus, '发现 ' + label + '，点击「检查更新」立即更新');
        ui.updateCheckBtn.textContent = '立即更新';
      }
    } catch (error) {
      setText(ui.updateStatus, '检查更新失败：' + (error && error.message ? error.message : '网络错误'));
    } finally {
      updateChecking = false;
    }
  }

  async function installUpdate() {
    setText(ui.updateStatus, '正在下载并安装更新…');
    try {
      const result = await window.salary.installUpdate();
      if (!result || result.error) {
        setText(ui.updateStatus, '更新失败：' + ((result && result.error) || '未知错误'));
        return;
      }
      setText(ui.updateStatus, '更新完成，应用即将重启…');
    } catch (error) {
      setText(ui.updateStatus, '更新失败：' + (error && error.message ? error.message : '未知错误'));
    }
  }

  /* ----------------------------- 视图 ----------------------------- */

  function openSettings() {
    if (view === 'settings' || !computed) return;
    view = 'settings';
    ui.mainView.hidden = true;
    ui.settingsView.hidden = false;
    ui.settingsBtn.classList.add('active');
    ui.settingsBtn.title = '返回主界面';
    setText(ui.headerTitle, '设置');
    window.salary.setView('settings');
    updateDerivedUI(computed);
  }

  function closeSettings() {
    if (view !== 'settings') return;
    view = 'widget';
    ui.settingsView.hidden = true;
    ui.mainView.hidden = false;
    ui.settingsBtn.classList.remove('active');
    ui.settingsBtn.title = '设置';
    setText(ui.headerTitle, 'salary-time');
    window.salary.setView('widget');
  }

  /* ----------------------------- 工具 ----------------------------- */

  function toSeconds(value) {
    const parts = String(value).split(':');
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60;
  }

  function formatMoney(value) {
    return moneyFormatter.format(Number.isFinite(value) ? value : 0);
  }

  function formatPercent(fraction) {
    const percent = Math.min(1, Math.max(0, fraction)) * 100;
    return (percent >= 99.95 ? '100' : percent.toFixed(1)) + '%';
  }

  function formatCountdown(seconds) {
    const total = Math.max(0, Math.ceil(seconds));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return pad2(h) + ':' + pad2(m) + ':' + pad2(s);
  }

  function formatDuration(seconds) {
    const minutes = Math.round(seconds / 60);
    if (minutes <= 0) return '';
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (h && m) return h + 'h' + m + 'm';
    if (h) return h + 'h';
    return m + 'm';
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function trimNumber(value) {
    if (!Number.isFinite(value)) return '0';
    return String(Number(value.toFixed(4)));
  }

  function setText(element, text) {
    if (element && element.textContent !== text) element.textContent = text;
  }
})();
