(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SalaryDefaults = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_SETTINGS = Object.freeze({
    // 固定月薪
    baseSalary: 10000,
    housingAllowance: 1000,
    // 课时绩效
    classRate: 35,
    morningClasses: 3,
    afternoonClasses: 3,
    morningCoefficient: 1,
    afternoonCoefficient: 1,
    // 学期课表：{ id, year, term: 1|2, startDate, endDate,
    //   week: { 1: { morning, afternoon }, ... 5: {...} } }
    semesters: [],
    // 临时调课：{ id, weekStart: 'YYYY-MM-DD'(周一), day: 1-5|null,
    //   morning, afternoon, applyNextWeek }
    weekOverrides: [],
    // 工作时间
    workStart: '08:20',
    workEnd: '16:30',
    lunchStart: '11:40',
    lunchEnd: '14:20',
    // 系统
    alwaysOnTop: true,
    openAtLogin: false,
    autoUpdateCheck: true,
    autoInstallUpdates: true,
    windowBounds: null
  });

  return { DEFAULT_SETTINGS };
});
