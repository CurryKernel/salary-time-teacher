(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./defaults.js'));
  } else {
    root.SalaryCalc = factory(root.SalaryDefaults);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Defaults) {
  'use strict';

  const BASE = Defaults.DEFAULT_SETTINGS;
  const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function toNumber(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(value, min, max, fallback) {
    return Math.min(max, Math.max(min, toNumber(value, fallback)));
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatDateKey(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function parseDateKey(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim());
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const date = new Date(year, month, day);
    if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) {
      return null;
    }
    return date;
  }

  function addDays(date, days) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  }

  function startOfWeekMonday(date) {
    const day = date.getDay();
    const offset = day === 0 ? 6 : day - 1;
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() - offset);
  }

  function normalizeClassCount(value, fallback) {
    return Math.floor(clamp(value, 0, 20, fallback));
  }

  /** 学期课表：按学年 + 学期去重，保留有效日期和周一至周五节数 */
  function normalizeSemesters(input) {
    if (!Array.isArray(input)) return [];
    const byTerm = new Map();
    for (const item of input) {
      if (!item || typeof item !== 'object') continue;
      const year = Number(item.year);
      const term = Number(item.term) === 2 ? 2 : 1;
      const start = parseDateKey(item.startDate);
      const end = parseDateKey(item.endDate);
      if (!Number.isInteger(year) || year < 2000 || year > 2100 ||
          !start || !end || start > end) continue;
      const week = {};
      for (let weekday = 1; weekday <= 5; weekday++) {
        const source = item.week && item.week[weekday] ? item.week[weekday] : {};
        week[weekday] = {
          morning: normalizeClassCount(source.morning, 0),
          afternoon: normalizeClassCount(source.afternoon, 0)
        };
      }
      const key = year + '-' + term;
      byTerm.set(key, {
        id: typeof item.id === 'string' && item.id ? item.id : key,
        year,
        term,
        startDate: formatDateKey(start),
        endDate: formatDateKey(end),
        week
      });
    }
    return Array.from(byTerm.values())
      .sort((a, b) => (a.year - b.year) || (a.term - b.term));
  }

  /** 临时调课：weekStart 统一归一化到周一 */
  function normalizeWeekOverrides(input) {
    if (!Array.isArray(input)) return [];
    const list = [];
    for (let index = 0; index < input.length; index++) {
      const item = input[index];
      if (!item || typeof item !== 'object') continue;
      const date = parseDateKey(item.weekStart);
      if (!date) continue;
      const weekStart = formatDateKey(startOfWeekMonday(date));
      const dayValue = item.day == null || item.day === '' ? NaN : Number(item.day);
      const day = Number.isInteger(dayValue) && dayValue >= 0 && dayValue <= 6
        ? dayValue
        : null;
      list.push({
        id: typeof item.id === 'string' && item.id ? item.id : 'override-' + index,
        weekStart,
        day,
        morning: normalizeClassCount(item.morning, 0),
        afternoon: normalizeClassCount(item.afternoon, 0),
        applyNextWeek: !!item.applyNextWeek
      });
    }
    return list.sort((a, b) => (a.weekStart < b.weekStart ? -1 : a.weekStart > b.weekStart ? 1 : 0));
  }

  function semesterForDate(date, settings) {
    const s = normalizeSettings(settings);
    const key = formatDateKey(date);
    let hit = null;
    for (const semester of s.semesters) {
      if (key >= semester.startDate && key <= semester.endDate) hit = semester;
    }
    return hit;
  }

  function findWeekOverride(date, settings) {
    const s = normalizeSettings(settings);
    if (s.weekOverrides.length === 0) return null;
    const currentMonday = formatDateKey(startOfWeekMonday(date));
    const previousMonday = formatDateKey(addDays(startOfWeekMonday(date), -7));
    const weekday = date.getDay();
    const candidates = [];
    for (const override of s.weekOverrides) {
      const sameWeek = override.weekStart === currentMonday;
      const nextWeekEffect = override.applyNextWeek && override.weekStart === previousMonday;
      if (!sameWeek && !nextWeekEffect) continue;
      if (override.day != null && override.day !== weekday) continue;
      candidates.push({
        override,
        distance: sameWeek ? 0 : 1,
        specific: override.day == null ? 0 : 1
      });
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => (a.distance - b.distance) || (a.specific - b.specific));
    return candidates[candidates.length - 1].override;
  }

  /** 某天实际节数：学期课表 → 临时调课覆盖；没有学期时回退到全局默认节数 */
  function classCountsForDate(date, settings) {
    const s = normalizeSettings(settings);
    if (dayType(date) === 'rest') {
      return {
        morning: 0,
        afternoon: 0,
        total: 0,
        source: 'rest',
        semester: null,
        override: null
      };
    }
    const semester = semesterForDate(date, s);
    let morning;
    let afternoon;
    let source;
    if (s.semesters.length > 0) {
      if (semester) {
        const week = semester.week[date.getDay()] || { morning: 0, afternoon: 0 };
        morning = week.morning;
        afternoon = week.afternoon;
        source = 'semester';
      } else {
        morning = 0;
        afternoon = 0;
        source = 'break';
      }
    } else {
      morning = s.morningClasses;
      afternoon = s.afternoonClasses;
      source = 'default';
    }
    const override = findWeekOverride(date, s);
    if (override) {
      morning = override.morning;
      afternoon = override.afternoon;
      source = 'override';
    }
    return {
      morning,
      afternoon,
      total: morning + afternoon,
      source,
      semester,
      override
    };
  }

  function classPayForDate(date, settings) {
    const s = normalizeSettings(settings);
    const counts = classCountsForDate(date, s);
    return (counts.morning * s.morningCoefficient +
      counts.afternoon * s.afternoonCoefficient) * s.classRate;
  }

  function classBreakdownForDate(date, settings) {
    const s = normalizeSettings(settings);
    const counts = classCountsForDate(date, s);
    const morningPay = counts.morning * s.morningCoefficient * s.classRate;
    const afternoonPay = counts.afternoon * s.afternoonCoefficient * s.classRate;
    return {
      morningClasses: counts.morning,
      afternoonClasses: counts.afternoon,
      totalClasses: counts.total,
      morningCoefficient: s.morningCoefficient,
      afternoonCoefficient: s.afternoonCoefficient,
      morningPay,
      afternoonPay,
      totalPay: morningPay + afternoonPay,
      source: counts.source,
      semester: counts.semester,
      override: counts.override
    };
  }

  function normalizeSettings(settings) {
    const s = Object.assign({}, BASE, settings || {});
    s.baseSalary = clamp(s.baseSalary, 0, 1e9, BASE.baseSalary);
    s.housingAllowance = clamp(s.housingAllowance, 0, 1e9, BASE.housingAllowance);
    s.classRate = clamp(s.classRate, 0, 10000, BASE.classRate);
    s.morningClasses = Math.floor(clamp(s.morningClasses, 0, 20, BASE.morningClasses));
    s.afternoonClasses = Math.floor(clamp(s.afternoonClasses, 0, 20, BASE.afternoonClasses));
    s.morningCoefficient = clamp(s.morningCoefficient, 0, 5, BASE.morningCoefficient);
    s.afternoonCoefficient = clamp(s.afternoonCoefficient, 0, 5, BASE.afternoonCoefficient);
    s.semesters = normalizeSemesters(s.semesters);
    s.weekOverrides = normalizeWeekOverrides(s.weekOverrides);
    s.alwaysOnTop = s.alwaysOnTop !== false;
    s.openAtLogin = !!s.openAtLogin;
    s.autoUpdateCheck = s.autoUpdateCheck !== false;
    s.autoInstallUpdates = s.autoInstallUpdates !== false;
    return s;
  }

  function daysInMonth(year, month) {
    return new Date(year, month + 1, 0).getDate();
  }

  /** 当月周一至周五的天数 */
  function countWeekdays(year, month) {
    let count = 0;
    const total = daysInMonth(year, month);
    for (let day = 1; day <= total; day++) {
      const weekday = new Date(year, month, day).getDay();
      if (weekday >= 1 && weekday <= 5) count++;
    }
    return count;
  }

  /** 当月计薪天数：按周一至周五自动统计（双休） */
  function effectiveWorkdays(settings, year, month) {
    return countWeekdays(year, month);
  }

  function parseTimeToSeconds(value) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
    if (!match) return null;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour > 23 || minute > 59) return null;
    return hour * 3600 + minute * 60;
  }

  /** 一天的工作时段（扣除午休），单位秒 */
  function workPeriod(settings) {
    const s = normalizeSettings(settings);
    const start = parseTimeToSeconds(s.workStart);
    let end = parseTimeToSeconds(s.workEnd);
    let lunchStart = parseTimeToSeconds(s.lunchStart);
    let lunchEnd = parseTimeToSeconds(s.lunchEnd);

    const safeStart = start == null ? 8 * 3600 + 20 * 60 : start;
    let safeEnd = end == null ? 16 * 3600 + 30 * 60 : end;
    if (safeEnd <= safeStart) safeEnd = Math.min(24 * 3600, safeStart + 8 * 3600);
    let safeLunchStart = lunchStart == null ? 11 * 3600 + 40 * 60 : lunchStart;
    let safeLunchEnd = lunchEnd == null ? 14 * 3600 + 20 * 60 : lunchEnd;

    safeLunchStart = Math.min(Math.max(safeLunchStart, safeStart), safeEnd);
    safeLunchEnd = Math.min(Math.max(safeLunchEnd, safeStart), safeEnd);
    if (safeLunchEnd < safeLunchStart) {
      const tmp = safeLunchStart;
      safeLunchStart = safeLunchEnd;
      safeLunchEnd = tmp;
    }

    const lunch = safeLunchEnd - safeLunchStart;
    const total = Math.max(0, safeEnd - safeStart - lunch);

    return {
      start: safeStart,
      end: safeEnd,
      lunchStart: safeLunchStart,
      lunchEnd: safeLunchEnd,
      lunchSeconds: lunch,
      totalSeconds: total
    };
  }

  /** workday | rest（双休，没有加班/月末周六） */
  function dayType(date) {
    const weekday = date.getDay();
    return weekday >= 1 && weekday <= 5 ? 'workday' : 'rest';
  }

  /** 每天课时费 = (上午节数 × 上午系数 + 下午节数 × 下午系数) × 课时单价 */
  function classPayPerDay(settings) {
    const s = normalizeSettings(settings);
    const weightedClasses =
      s.morningClasses * s.morningCoefficient +
      s.afternoonClasses * s.afternoonCoefficient;
    return weightedClasses * s.classRate;
  }

  /** 每天固定工资 = (基本工资 + 房补) ÷ 当月计薪天数 */
  function fixedPayPerDay(settings, year, month) {
    const s = normalizeSettings(settings);
    const workdays = effectiveWorkdays(s, year, month);
    if (!workdays || workdays <= 0) return 0;
    return (s.baseSalary + s.housingAllowance) / workdays;
  }

  function classBreakdown(settings) {
    const s = normalizeSettings(settings);
    const morningPay = s.morningClasses * s.morningCoefficient * s.classRate;
    const afternoonPay = s.afternoonClasses * s.afternoonCoefficient * s.classRate;
    return {
      morningClasses: s.morningClasses,
      afternoonClasses: s.afternoonClasses,
      totalClasses: s.morningClasses + s.afternoonClasses,
      morningCoefficient: s.morningCoefficient,
      afternoonCoefficient: s.afternoonCoefficient,
      morningPay,
      afternoonPay,
      totalPay: morningPay + afternoonPay
    };
  }

  function dayAmountForDate(date, settings) {
    const s = normalizeSettings(settings);
    if (dayType(date) === 'rest') return 0;
    return fixedPayPerDay(s, date.getFullYear(), date.getMonth()) + classPayForDate(date, s);
  }

  function secondsOfDay(date) {
    return date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds() +
      date.getMilliseconds() / 1000;
  }

  function fractionAt(date, settings) {
    if (dayType(date) === 'rest') return 0;
    const period = workPeriod(settings);
    if (period.totalSeconds <= 0) {
      return secondsOfDay(date) >= period.end ? 1 : 0;
    }
    const now = secondsOfDay(date);
    if (now <= period.start) return 0;
    if (now >= period.end) return 1;

    const elapsed = now - period.start;
    const lunchOverlap = Math.max(0, Math.min(now, period.lunchEnd) - period.lunchStart);
    const worked = elapsed - lunchOverlap;
    return Math.min(1, Math.max(0, worked / period.totalSeconds));
  }

  /** before | morning | lunch | afternoon | after | rest */
  function phaseAt(date, settings) {
    if (dayType(date) === 'rest') return 'rest';
    const period = workPeriod(settings);
    const now = secondsOfDay(date);
    if (now < period.start) return 'before';
    if (now >= period.end) return 'after';

    if (period.lunchSeconds <= 0) {
      return now < (period.start + period.end) / 2 ? 'morning' : 'afternoon';
    }
    if (now < period.lunchStart) return 'morning';
    if (now < period.lunchEnd) return 'lunch';
    return 'afternoon';
  }

  function remainingSecondsAt(date, settings) {
    const period = workPeriod(settings);
    const now = secondsOfDay(date);
    switch (phaseAt(date, settings)) {
      case 'before': return Math.max(0, period.start - now);
      case 'morning': return Math.max(0, (period.lunchSeconds > 0 ? period.lunchStart : period.end) - now);
      case 'lunch': return Math.max(0, period.lunchEnd - now);
      case 'afternoon': return Math.max(0, period.end - now);
      default: return 0;
    }
  }

  function dateKey(date) {
    return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
  }

  function earnedOnDate(date, now, settings) {
    const dayAmount = dayAmountForDate(date, settings);
    const key = dateKey(date);
    const todayKey = dateKey(now);
    if (key < todayKey) return dayAmount;
    if (key > todayKey) return 0;
    return dayAmount * fractionAt(now, settings);
  }

  function sumDays(startDate, endDate, now, settings, fullDay) {
    let total = 0;
    const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
    const last = dateKey(endDate);
    while (dateKey(cursor) <= last) {
      total += fullDay ? dayAmountForDate(cursor, settings) : earnedOnDate(cursor, now, settings);
      cursor.setDate(cursor.getDate() + 1);
    }
    return total;
  }

  function formatMonthDay(date) {
    return (date.getMonth() + 1) + '/' + date.getDate();
  }

  function compute(now, settings) {
    const s = normalizeSettings(settings);
    const date = now instanceof Date ? now : new Date(now);
    const year = date.getFullYear();
    const month = date.getMonth();
    const day = date.getDate();

    const totalDays = daysInMonth(year, month);
    const type = dayType(date);
    const period = workPeriod(s);
    const fraction = fractionAt(date, s);
    const workdays = effectiveWorkdays(s, year, month);
    const autoWorkdays = countWeekdays(year, month);
    const fixedDaily = fixedPayPerDay(s, year, month);
    const classes = classBreakdownForDate(date, s);
    const classDaily = classes.totalPay;
    const dayAmount = fixedDaily + classDaily;
    const todayEarned = dayAmount * fraction;
    const phase = phaseAt(date, s);

    let monthly = 0;
    for (let d = 1; d <= day; d++) {
      monthly += earnedOnDate(new Date(year, month, d), date, s);
    }

    const monday = startOfWeekMonday(date);
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    const weekly = sumDays(monday, date, date, s, false);
    const monthProjected = sumDays(new Date(year, month, 1), new Date(year, month, totalDays), date, s, true);
    const weekProjected = sumDays(monday, sunday, date, s, true);

    return {
      now: date,
      year,
      month,
      day,
      dateLabel: (month + 1) + '月' + day + '日 ' + WEEKDAY_NAMES[date.getDay()],
      monthLabel: (month + 1) + '月',
      weekRangeLabel: formatMonthDay(monday) + ' - ' + formatMonthDay(sunday),
      dayType: type,
      phase,
      fraction,
      dayAmount,
      fixedDaily,
      classDaily,
      todayEarned,
      todayFixedEarned: fixedDaily * fraction,
      todayClassEarned: classDaily * fraction,
      todayRemaining: Math.max(0, dayAmount - todayEarned),
      monthly,
      weekly,
      monthProjected,
      weekProjected,
      monthPercent: monthProjected > 0 ? Math.min(1, monthly / monthProjected) : 0,
      weekPercent: weekProjected > 0 ? Math.min(1, weekly / weekProjected) : 0,
      countdownSeconds: remainingSecondsAt(date, s),
      remainingWorkSeconds: Math.max(0, period.totalSeconds * (1 - fraction)),
      totalWorkSeconds: period.totalSeconds,
      effectiveWorkdays: workdays,
      autoWorkdays,
      totalClasses: classes.totalClasses,
      morningClasses: classes.morningClasses,
      afternoonClasses: classes.afternoonClasses,
      morningCoefficient: classes.morningCoefficient,
      afternoonCoefficient: classes.afternoonCoefficient,
      morningPay: classes.morningPay,
      afternoonPay: classes.afternoonPay,
      classSource: classes.source,
      isOverride: classes.source === 'override',
      semesterLabel: classes.semester
        ? classes.semester.year + ' 第' + (classes.semester.term === 2 ? '二' : '一') + '学期'
        : '',
      classSourceLabel: classes.source === 'semester'
        ? (classes.semester.year + ' 第' + (classes.semester.term === 2 ? '二' : '一') + '学期课表')
        : classes.source === 'override'
          ? '临时调课'
          : classes.source === 'break'
            ? '学期外 · 不计课时'
            : classes.source === 'rest'
              ? '休息日'
              : '默认节数',
      classRate: s.classRate,
      hourlyRate: period.totalSeconds > 0 ? dayAmount / (period.totalSeconds / 3600) : 0
    };
  }

  return {
    WEEKDAY_NAMES,
    normalizeSettings,
    daysInMonth,
    countWeekdays,
    effectiveWorkdays,
    parseTimeToSeconds,
    workPeriod,
    dayType,
    classPayPerDay,
    fixedPayPerDay,
    classBreakdown,
    classBreakdownForDate,
    classCountsForDate,
    classPayForDate,
    semesterForDate,
    findWeekOverride,
    normalizeSemesters,
    normalizeWeekOverrides,
    formatDateKey,
    parseDateKey,
    dayAmountForDate,
    fractionAt,
    phaseAt,
    remainingSecondsAt,
    earnedOnDate,
    startOfWeekMonday,
    compute
  };
});
