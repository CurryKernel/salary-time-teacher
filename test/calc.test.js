'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { DEFAULT_SETTINGS } = require('../src/shared/defaults.js');
const calc = require('../src/shared/calc.js');
const schedule = require('../src/shared/schedule.js');

const near = (actual, expected, epsilon = 1e-6) => {
  assert.ok(Math.abs(actual - expected) < epsilon,
    `expected ${actual} to be within ${epsilon} of ${expected}`);
};

const settings = (patch) => Object.assign({}, DEFAULT_SETTINGS, patch);

const fixedDaily = (base, housing, days) => (base + housing) / days;
const classDaily = (rate, morning, morningCoeff, afternoon, afternoonCoeff) =>
  (morning * morningCoeff + afternoon * afternoonCoeff) * rate;

test('2026 年 11 月有 21 个工作日（周一至周五）', () => {
  assert.equal(calc.countWeekdays(2026, 10), 21);
  assert.equal(calc.effectiveWorkdays(settings(), 2026, 10), 21);
});

test('默认：基本工资 10000 + 房补 1000，课时费 6 节 × 35 = 210/天', () => {
  const s = settings();
  const fixed = fixedDaily(10000, 1000, 21);
  assert.equal(calc.classPayPerDay(s), 210);
  near(calc.fixedPayPerDay(s, 2026, 10), fixed);
  near(calc.classPayPerDay(s), classDaily(35, 3, 1, 3, 1));
});

test('普通工作日日薪 = 固定日薪 + 课时费', () => {
  const s = settings();
  const wednesday = new Date(2026, 10, 11);
  assert.equal(calc.dayType(wednesday), 'workday');
  near(calc.dayAmountForDate(wednesday, s), fixedDaily(10000, 1000, 21) + 210);
});

test('周末双休，不计薪', () => {
  const s = settings();
  for (const day of [7, 8]) {
    const weekend = new Date(2026, 10, day);
    assert.equal(calc.dayType(weekend), 'rest');
    assert.equal(calc.dayAmountForDate(weekend, s), 0);
    assert.equal(calc.compute(new Date(2026, 10, day, 10, 0), s).todayEarned, 0);
  }
});

test('课时系数：上午 0.9、下午 1.0', () => {
  const s = settings({ morningCoefficient: 0.9 });
  const wednesday = new Date(2026, 10, 11);
  near(calc.classPayPerDay(s), classDaily(35, 3, 0.9, 3, 1));
  near(calc.classPayPerDay(s), 199.5);
  near(calc.dayAmountForDate(wednesday, s), fixedDaily(10000, 1000, 21) + 199.5);
});

test('可自定义上午/下午节数与系数', () => {
  const s = settings({
    morningClasses: 4,
    afternoonClasses: 2,
    morningCoefficient: 0.8,
    afternoonCoefficient: 1.0
  });
  near(calc.classPayPerDay(s), (4 * 0.8 + 2 * 1) * 35);
  const classes = calc.classBreakdown(s);
  assert.equal(classes.totalClasses, 6);
  near(classes.morningPay, 4 * 0.8 * 35);
  near(classes.afternoonPay, 2 * 35);
});

test('工时进度：08:20-11:40，午休 11:40-14:20，14:20-16:30', () => {
  const s = settings();
  const at = (h, m) => new Date(2026, 10, 11, h, m, 0);
  near(calc.fractionAt(at(8, 0), s), 0);
  near(calc.fractionAt(at(8, 20), s), 0);
  near(calc.fractionAt(at(9, 20), s), 1 / 5.5);
  near(calc.fractionAt(at(11, 40), s), 3.3333333333333335 / 5.5);
  near(calc.fractionAt(at(12, 30), s), 3.3333333333333335 / 5.5);
  near(calc.fractionAt(at(14, 20), s), 3.3333333333333335 / 5.5);
  near(calc.fractionAt(at(15, 20), s), 4.333333333333333 / 5.5);
  near(calc.fractionAt(at(16, 30), s), 1);
  near(calc.fractionAt(at(18, 0), s), 1);
});

test('状态：上班前 / 上午 / 午休 / 下午 / 下班后 / 休息日', () => {
  const s = settings();
  const at = (h, m) => new Date(2026, 10, 11, h, m, 0);
  assert.equal(calc.phaseAt(at(8, 0), s), 'before');
  assert.equal(calc.phaseAt(at(9, 0), s), 'morning');
  assert.equal(calc.phaseAt(at(12, 0), s), 'lunch');
  assert.equal(calc.phaseAt(at(15, 0), s), 'afternoon');
  assert.equal(calc.phaseAt(at(17, 0), s), 'after');
  assert.equal(calc.phaseAt(new Date(2026, 10, 7, 10, 0), s), 'rest');
});

test('倒计时：上班前 / 距午休 / 午休 / 距下班', () => {
  const s = settings();
  const at = (h, m) => new Date(2026, 10, 11, h, m, 0);
  assert.equal(calc.compute(at(8, 0), s).countdownSeconds, 1200);
  assert.equal(calc.compute(at(11, 0), s).countdownSeconds, 2400);
  assert.equal(calc.compute(at(12, 0), s).countdownSeconds, 8400);
  assert.equal(calc.compute(at(15, 0), s).countdownSeconds, 5400);
  assert.equal(calc.compute(at(17, 0), s).countdownSeconds, 0);
});

test('今日已赚包含课时费，午休冻结', () => {
  const s = settings();
  const day = fixedDaily(10000, 1000, 21) + 210;
  const noon = calc.compute(new Date(2026, 10, 11, 12, 0, 0), s);
  const lunch = calc.compute(new Date(2026, 10, 11, 12, 30, 0), s);
  const evening = calc.compute(new Date(2026, 10, 11, 19, 0, 0), s);
  near(noon.todayEarned, day * (3.3333333333333335 / 5.5));
  near(lunch.todayEarned, noon.todayEarned);
  near(lunch.todayClassEarned, 210 * (3.3333333333333335 / 5.5));
  near(evening.todayEarned, day);
});

test('本月 / 本周累计包含课时费（11 月 11 日 19:00）', () => {
  const s = settings();
  const now = new Date(2026, 10, 11, 19, 0, 0);
  const day = fixedDaily(10000, 1000, 21) + 210;
  const result = calc.compute(now, s);

  // 11/2-11/6 + 11/9-11/11 = 8 个工作日
  near(result.monthly, 8 * day);
  // 本周 11/9-11/15 已过 3 个工作日
  near(result.weekly, 3 * day);
  assert.equal(result.weekRangeLabel, '11/9 - 11/15');
  assert.equal(result.phase, 'after');
});

test('本月预计 = 基本工资 + 房补 + 21 天课时费', () => {
  const s = settings();
  const result = calc.compute(new Date(2026, 10, 11, 10, 0, 0), s);
  near(result.monthProjected, 10000 + 1000 + 21 * 210);
  near(result.monthProjected, 15410);
  near(result.weekProjected, 5 * (fixedDaily(10000, 1000, 21) + 210));
});

test('自定义工作时间与午休', () => {
  const s = settings({ workStart: '09:00', workEnd: '17:00', lunchStart: '12:00', lunchEnd: '13:00' });
  const at = (h, m) => new Date(2026, 10, 11, h, m, 0);
  near(calc.fractionAt(at(10, 0), s), 1 / 7);
  near(calc.fractionAt(at(12, 30), s), 3 / 7);
  near(calc.fractionAt(at(14, 0), s), 4 / 7);
});

test('基本工资、房补、课时单价为 0 时不报错', () => {
  const s = settings({ baseSalary: 0, housingAllowance: 0, classRate: 0 });
  const result = calc.compute(new Date(2026, 10, 11, 12, 0, 0), s);
  assert.equal(result.dayAmount, 0);
  assert.equal(result.todayEarned, 0);
  assert.equal(result.dayType, 'workday');
  near(result.fraction, 3.3333333333333335 / 5.5);
});

test('课时费按 (上午节数 × 上午系数 + 下午节数 × 下午系数) 计算', () => {
  const s = settings({
    morningClasses: 5,
    afternoonClasses: 1,
    morningCoefficient: 0.8,
    afternoonCoefficient: 1.0,
    classRate: 40
  });
  near(calc.classPayPerDay(s), (5 * 0.8 + 1) * 40);
  near(calc.classPayPerDay(s), 200);
});

test('学期课表：按周一至周五的上午 / 下午节数计算课时费', () => {
  const s = settings({
    semesters: [{
      id: '2026-1',
      year: 2026,
      term: 1,
      startDate: '2026-11-02',
      endDate: '2026-11-30',
      week: {
        1: { morning: 2, afternoon: 1 },
        2: { morning: 3, afternoon: 2 },
        3: { morning: 1, afternoon: 0 },
        4: { morning: 4, afternoon: 1 },
        5: { morning: 0, afternoon: 2 }
      }
    }]
  });
  const tuesday = new Date(2026, 10, 10);
  const wednesday = new Date(2026, 10, 11);
  const counts = calc.classCountsForDate(tuesday, s);
  assert.equal(counts.morning, 3);
  assert.equal(counts.afternoon, 2);
  assert.equal(counts.source, 'semester');
  near(calc.classPayForDate(tuesday, s), (3 + 2) * 35);
  near(calc.classPayForDate(wednesday, s), 1 * 35);

  const result = calc.compute(new Date(2026, 10, 11, 19, 0, 0), s);
  near(result.classDaily, 35);
  near(result.dayAmount, fixedDaily(10000, 1000, 21) + 35);
  assert.equal(result.classSource, 'semester');
  assert.equal(result.semesterLabel, '2026 第一学期');
});

test('学期课表：学期外不计课时费，未配置学期时回退默认节数', () => {
  const s = settings({
    semesters: [{
      year: 2026,
      term: 1,
      startDate: '2026-09-01',
      endDate: '2026-11-30',
      week: { 1: { morning: 2, afternoon: 2 }, 2: { morning: 2, afternoon: 2 },
        3: { morning: 2, afternoon: 2 }, 4: { morning: 2, afternoon: 2 },
        5: { morning: 2, afternoon: 2 } }
    }]
  });
  const december = new Date(2026, 11, 1);
  const counts = calc.classCountsForDate(december, s);
  assert.equal(counts.source, 'break');
  assert.equal(counts.total, 0);
  assert.equal(calc.classPayForDate(december, s), 0);

  const plain = settings();
  const fallback = calc.classCountsForDate(december, plain);
  assert.equal(fallback.source, 'default');
  assert.equal(fallback.morning, 3);
  assert.equal(fallback.afternoon, 3);
});

test('临时调课：只影响本周，不影响下周', () => {
  const s = settings({
    semesters: [{
      year: 2026,
      term: 1,
      startDate: '2026-11-02',
      endDate: '2026-11-30',
      week: { 1: { morning: 2, afternoon: 2 }, 2: { morning: 2, afternoon: 2 },
        3: { morning: 2, afternoon: 2 }, 4: { morning: 2, afternoon: 2 },
        5: { morning: 2, afternoon: 2 } }
    }],
    weekOverrides: [{
      weekStart: '2026-11-09',
      day: null,
      morning: 5,
      afternoon: 1,
      applyNextWeek: false
    }]
  });
  const thisWeek = new Date(2026, 10, 10);
  const nextWeek = new Date(2026, 10, 17);
  assert.equal(calc.classCountsForDate(thisWeek, s).source, 'override');
  assert.equal(calc.classCountsForDate(thisWeek, s).morning, 5);
  assert.equal(calc.classCountsForDate(nextWeek, s).source, 'semester');
  assert.equal(calc.classCountsForDate(nextWeek, s).morning, 2);
});

test('临时调课：勾选影响下周后，下周同一范围也生效', () => {
  const s = settings({
    semesters: [{
      year: 2026,
      term: 1,
      startDate: '2026-11-02',
      endDate: '2026-11-30',
      week: { 1: { morning: 2, afternoon: 2 }, 2: { morning: 2, afternoon: 2 },
        3: { morning: 2, afternoon: 2 }, 4: { morning: 2, afternoon: 2 },
        5: { morning: 2, afternoon: 2 } }
    }],
    weekOverrides: [{
      weekStart: '2026-11-09',
      day: null,
      morning: 5,
      afternoon: 1,
      applyNextWeek: true
    }]
  });
  const nextWeek = new Date(2026, 10, 17);
  assert.equal(calc.classCountsForDate(nextWeek, s).source, 'override');
  assert.equal(calc.classCountsForDate(nextWeek, s).morning, 5);
  const weekAfter = new Date(2026, 10, 24);
  assert.equal(calc.classCountsForDate(weekAfter, s).source, 'semester');
  assert.equal(calc.classCountsForDate(weekAfter, s).morning, 2);
});

test('临时调课：某天调课优先于整周调课，且只影响该天', () => {
  const s = settings({
    semesters: [{
      year: 2026,
      term: 1,
      startDate: '2026-11-02',
      endDate: '2026-11-30',
      week: { 1: { morning: 2, afternoon: 2 }, 2: { morning: 2, afternoon: 2 },
        3: { morning: 2, afternoon: 2 }, 4: { morning: 2, afternoon: 2 },
        5: { morning: 2, afternoon: 2 } }
    }],
    weekOverrides: [
      { weekStart: '2026-11-09', day: null, morning: 5, afternoon: 1, applyNextWeek: false },
      { weekStart: '2026-11-09', day: 3, morning: 1, afternoon: 0, applyNextWeek: false }
    ]
  });
  const wednesday = new Date(2026, 10, 11);
  const tuesday = new Date(2026, 10, 10);
  assert.equal(calc.classCountsForDate(wednesday, s).morning, 1);
  assert.equal(calc.classCountsForDate(wednesday, s).afternoon, 0);
  assert.equal(calc.classCountsForDate(tuesday, s).morning, 5);
  assert.equal(calc.classCountsForDate(tuesday, s).afternoon, 1);
});

test('学期与调课记录：非法数据被忽略，调课周统一为周一', () => {
  const semesters = calc.normalizeSemesters([
    { year: 2026, term: 1, startDate: '2026-09-01', endDate: '2026-09-30', week: {} },
    { year: 2026, term: 1, startDate: '2026-10-01', endDate: '2026-09-30', week: {} },
    { year: 1999, term: 1, startDate: '2026-09-01', endDate: '2026-09-30', week: {} }
  ]);
  assert.equal(semesters.length, 1);
  assert.equal(semesters[0].startDate, '2026-09-01');

  const overrides = calc.normalizeWeekOverrides([
    { weekStart: '2026-11-11', day: null, morning: 2, afternoon: 1 },
    { weekStart: '2026-11-12', day: 3, morning: 1, afternoon: 0, applyNextWeek: true }
  ]);
  assert.equal(overrides.length, 2);
  assert.equal(overrides[0].weekStart, '2026-11-09');
  assert.equal(overrides[0].day, null);
  assert.equal(overrides[1].weekStart, '2026-11-09');
  assert.equal(overrides[1].day, 3);
  assert.equal(overrides[1].applyNextWeek, true);
});


test('课表导入：CSV 支持中文星期与数字星期', () => {
  const week = schedule.parseCsv('周一,2,1\n星期二,3,0\n3,1,2\n');
  assert.equal(week[1].morning, 2);
  assert.equal(week[1].afternoon, 1);
  assert.equal(week[2].morning, 3);
  assert.equal(week[2].afternoon, 0);
  assert.equal(week[3].morning, 1);
  assert.equal(week[3].afternoon, 2);
  assert.equal(week[4].morning, 0);
  assert.equal(week[5].afternoon, 0);
  assert.throws(() => schedule.parseCsv('bad data'), /没有识别到课表/);
});

test('课表导入：JSON 支持单个学期、数组和表单元数据补全', () => {
  const meta = { year: 2026, term: 2, startDate: '2026-02-23', endDate: '2026-07-03' };
  const one = schedule.parseJson(JSON.stringify({
    week: { 1: { morning: 2, afternoon: 1 } }
  }), meta);
  assert.equal(one.length, 1);
  assert.equal(one[0].year, 2026);
  assert.equal(one[0].term, 2);
  assert.equal(one[0].startDate, '2026-02-23');
  assert.equal(one[0].week[1].morning, 2);

  const many = schedule.parseJson(JSON.stringify({
    semesters: [
      { year: 2026, term: 1, startDate: '2026-09-01', endDate: '2026-12-31', week: {} },
      { year: 2026, term: 2, startDate: '2026-02-23', endDate: '2026-07-03', week: {} }
    ]
  }), meta);
  assert.equal(many.length, 2);
  assert.throws(() => schedule.parseJson('{}', null), /没有有效的学期课表/);
});


test('学期课表：上午 / 下午使用不同系数分别计算', () => {
  const s = settings({
    morningCoefficient: 0.8,
    afternoonCoefficient: 1.2,
    semesters: [{
      year: 2026,
      term: 1,
      startDate: '2026-11-02',
      endDate: '2026-11-30',
      week: { 1: { morning: 2, afternoon: 3 }, 2: { morning: 2, afternoon: 3 },
        3: { morning: 2, afternoon: 3 }, 4: { morning: 2, afternoon: 3 },
        5: { morning: 2, afternoon: 3 } }
    }]
  });
  const monday = new Date(2026, 10, 9);
  const breakdown = calc.classBreakdownForDate(monday, s);
  near(breakdown.morningPay, 2 * 0.8 * 35);
  near(breakdown.afternoonPay, 3 * 1.2 * 35);
  near(breakdown.totalPay, (2 * 0.8 + 3 * 1.2) * 35);
  near(calc.classPayForDate(monday, s), 182);
});
