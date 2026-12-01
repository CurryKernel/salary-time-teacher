(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./calc.js'));
  } else {
    root.SalarySchedule = factory(root.SalaryCalc);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Calc) {
  'use strict';

  const WEEKDAY_NAMES = {
    '周一': 1, '星期一': 1,
    '周二': 2, '星期二': 2,
    '周三': 3, '星期三': 3,
    '周四': 4, '星期四': 4,
    '周五': 5, '星期五': 5
  };

  /** CSV：周一,上午节数,下午节数（也支持 1,3,2） */
  function parseCsv(text) {
    const week = {};
    let found = false;
    for (const line of String(text || '').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const parts = trimmed.split(/[,，\t]+/).map((part) => part.trim());
      if (parts.length < 3) continue;
      const weekday = WEEKDAY_NAMES[parts[0]] || Number(parts[0]);
      if (!Number.isInteger(weekday) || weekday < 1 || weekday > 5) continue;
      const morning = Number(parts[1]);
      const afternoon = Number(parts[2]);
      if (!Number.isFinite(morning) || !Number.isFinite(afternoon)) continue;
      week[weekday] = {
        morning: Math.min(20, Math.max(0, Math.floor(morning))),
        afternoon: Math.min(20, Math.max(0, Math.floor(afternoon)))
      };
      found = true;
    }
    if (!found) {
      throw new Error('CSV 中没有识别到课表，请使用「周一,上午节数,下午节数」格式');
    }
    for (let weekday = 1; weekday <= 5; weekday++) {
      if (!week[weekday]) week[weekday] = { morning: 0, afternoon: 0 };
    }
    return week;
  }

  /**
   * JSON：单个学期对象、学期数组，或 { semesters: [...] }。
   * 缺少 year/term/startDate/endDate 时使用 meta 中的表单值。
   */
  function parseJson(text, meta) {
    const parsed = JSON.parse(text);
    const rawItems = Array.isArray(parsed)
      ? parsed
      : (Array.isArray(parsed.semesters) ? parsed.semesters : [parsed]);
    const fallback = meta || {};
    const items = rawItems.map((item) => Object.assign({}, item, {
      year: item.year == null ? fallback.year : item.year,
      term: item.term == null ? fallback.term : item.term,
      startDate: item.startDate || fallback.startDate,
      endDate: item.endDate || fallback.endDate
    }));
    const normalized = Calc.normalizeSemesters(items);
    if (normalized.length === 0) {
      throw new Error('JSON 中没有有效的学期课表');
    }
    return normalized;
  }

  return {
    WEEKDAY_NAMES,
    parseCsv,
    parseJson
  };
});
