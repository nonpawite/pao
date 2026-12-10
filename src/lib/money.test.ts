import assert from 'node:assert/strict'
import { test } from 'node:test'

import { compactMoney, fieldAmount, isSum, currencySymbol, defaultCurrency, formatMoney, isCurrency, maxAmount, parseAmount, totalsByCurrency, typedAmount } from './money.ts'

test('THB looks the same in English and Thai', () => {
  for (const locale of ['en-GB', 'th-TH']) {
    assert.equal(formatMoney(123_400, 'THB', locale), '฿1,234')
    assert.equal(formatMoney(1_250, 'THB', locale), '฿12.50')
  }
})

test('negatives get a minus sign; the sign option adds a plus', () => {
  for (const locale of ['en-GB', 'th-TH']) {
    assert.equal(formatMoney(-500, 'THB', locale), '−฿5')
    assert.equal(formatMoney(-500, 'THB', locale, { sign: true }), '−฿5')
    assert.equal(formatMoney(500, 'THB', locale, { sign: true }), '+฿5')
    assert.equal(formatMoney(1_250, 'USD', locale, { sign: true }), '+$12.50')
  }
})

test('USD shows cents only when there are some', () => {
  for (const locale of ['en-GB', 'th-TH']) {
    assert.equal(formatMoney(123_400, 'USD', locale), '$1,234')
    assert.equal(formatMoney(5, 'USD', locale), '$0.05')
  }
})

test('JPY shows no decimals', () => {
  for (const locale of ['en-GB', 'th-TH']) {
    assert.equal(formatMoney(100_000, 'JPY', locale), '¥1,000')
    assert.equal(formatMoney(12_340, 'JPY', locale), '¥123')
    assert.equal(formatMoney(-12_350, 'JPY', locale), '−¥124')
  }
})

test('KWD is limited to 2 decimals', () => {
  for (const locale of ['en-GB', 'th-TH']) {
    assert.equal(formatMoney(1_250, 'KWD', locale), 'KWD\u00a012.50')
    assert.equal(formatMoney(1_200, 'KWD', locale), 'KWD\u00a012')
    assert.equal(formatMoney(1_250, 'KWD', locale, { sign: true }), '+KWD\u00a012.50')
  }
})

// The k/K and m/M case follows the platform's ICU data (macOS and Linux differ for en-GB), so compare without case.
const compact = (hundredths: number, currency: string, locale: string) => compactMoney(hundredths, currency, locale).toLowerCase()

test('THB axis ticks shorten thousands the way each language writes them', () => {
  for (const locale of ['en-GB', 'th-TH']) {
    assert.equal(compact(0, 'THB', locale), '\u0e3f0')
    assert.equal(compact(85_000, 'THB', locale), '\u0e3f850')
    assert.equal(compact(100_000, 'THB', locale), '\u0e3f1k')
    assert.equal(compact(128_400, 'THB', locale), '\u0e3f1.3k')
    assert.equal(compact(1_500_000, 'THB', locale), '\u0e3f15k')
    assert.equal(compact(123_456_700, 'THB', locale), '\u0e3f1.2m')
  }
})

test('axis ticks write the pocket currency where its amounts put it', () => {
  for (const locale of ['en-GB', 'th-TH']) {
    assert.equal(compact(85_000, 'JPY', locale), '\u00a5850')
    assert.equal(compact(4_500_000, 'JPY', locale), '\u00a545k')
    assert.equal(compact(128_400, 'CHF', locale), 'chf\u00a01.3k')
  }
})

test('parsing sums and thousands separators', () => {
  assert.equal(parseAmount('65', 'THB'), 6_500)
  assert.equal(parseAmount('120+45', 'THB'), 16_500)
  assert.equal(parseAmount('120+45+30', 'THB'), 19_500)
  assert.equal(parseAmount('120 + 45.50', 'THB'), 16_550)
  assert.equal(parseAmount('1,250.50', 'THB'), 125_050)
  assert.equal(parseAmount('1 250', 'THB'), 125_000)
})

test('parsing ignores a leading or trailing symbol of any currency', () => {
  assert.equal(parseAmount('฿65', 'THB'), 6_500)
  assert.equal(parseAmount('$12.50', 'THB'), 1_250)
  assert.equal(parseAmount('12.50 €', 'THB'), 1_250)
  assert.equal(parseAmount('¥1,000', 'THB'), 100_000)
  assert.equal(parseAmount('US$12', 'THB'), 1_200)
  assert.equal(parseAmount('CHF 12', 'THB'), 1_200)
  assert.equal(parseAmount('12 KWD', 'THB'), 1_200)
  assert.equal(parseAmount('USD 12', 'THB'), 1_200)
  assert.equal(parseAmount('KWD 12.5', 'THB'), 1_250)
  assert.equal(parseAmount('12 US$', 'THB'), 1_200)
  assert.equal(parseAmount('฿120+฿45', 'THB'), 16_500)
})

test('a typed sum is worked out like a calculator: × and ÷ before + and −', () => {
  assert.equal(parseAmount('120+45', 'THB'), 16_500)
  assert.equal(parseAmount('450−50', 'THB'), 40_000)
  assert.equal(parseAmount('35×4', 'THB'), 14_000)
  assert.equal(parseAmount('900÷3', 'THB'), 30_000)
  assert.equal(parseAmount('100+20×3', 'THB'), 16_000)
  assert.equal(parseAmount('100−90÷3', 'THB'), 7_000)
  // What a keyboard types works too.
  assert.equal(parseAmount('12-3', 'THB'), 900)
  assert.equal(parseAmount('12*3', 'THB'), 3_600)
  assert.equal(parseAmount('12/3', 'THB'), 400)
  assert.equal(parseAmount('35x4', 'THB'), 14_000)
})

test('an amount still being typed counts up to its last digit', () => {
  assert.equal(parseAmount('120+', 'THB'), 12_000)
  assert.equal(parseAmount('120×', 'THB'), 12_000)
  assert.equal(parseAmount('12.', 'THB'), 1_200)
  assert.equal(parseAmount('.5', 'USD'), 50)
})

test('a sum is told apart from a plain amount', () => {
  assert.equal(isSum('120+45'), true)
  assert.equal(isSum('900÷3'), true)
  assert.equal(isSum('120+'), false)
  assert.equal(isSum('120'), false)
})

test('a stored amount goes back into a field as plain digits', () => {
  assert.equal(fieldAmount(16_500), '165')
  assert.equal(fieldAmount(3_333), '33.33')
  assert.equal(fieldAmount(50), '0.5')
})

test('a sum that divides by zero or ends at zero or below is no amount', () => {
  for (const bad of ['10÷0', '50−80', '50−50', '0×5', '−5', '×5', '12++3']) {
    assert.equal(parseAmount(bad, 'THB'), null, bad)
  }
})

test('a sum is rounded once, to what the currency shows', () => {
  assert.equal(parseAmount('100÷3', 'THB'), 3_333)
  assert.equal(parseAmount('100÷3', 'JPY'), 3_300)
  assert.equal(parseAmount('0.1+0.2', 'USD'), 30)
})

test('parsing rejects junk', () => {
  for (const junk of ['', '0', 'abc', '$', '1.234', '12..5', '1e3', '12abc3', '12abc', '12 xyz', 'abc12', 'xyz$12']) {
    assert.equal(parseAmount(junk, 'THB'), null, junk)
  }
})

test('parsing keeps the decimals the currency shows, so rows and totals agree', () => {
  assert.equal(parseAmount('12.5', 'JPY'), 1_300)
  assert.equal(formatMoney(2 * parseAmount('12.5', 'JPY')!, 'JPY', 'en-GB'), '¥26')
  // The typed sum is one amount: 12.4 + 0.4 is ¥12.8, shown as ¥13.
  assert.equal(parseAmount('12.4+0.4', 'JPY'), 1_300)
  assert.equal(parseAmount('0.4', 'JPY'), null)
  assert.equal(parseAmount('12.55', 'KWD'), 1_255)
  assert.equal(parseAmount('12.55', 'USD'), 1_255)
})

test('tight cells can drop the currency sign', () => {
  for (const locale of ['en-GB', 'th-TH']) {
    assert.equal(formatMoney(123_450, 'THB', locale, { symbol: false }), '1,234.50')
    assert.equal(formatMoney(1_200, 'CHF', locale, { symbol: false }), '12')
    assert.equal(formatMoney(-500, 'USD', locale, { symbol: false }), '−5')
  }
})

test('pockets in one currency give one total', () => {
  const pockets = [
    { currency: 'THB', total: 10_000 },
    { currency: 'THB', total: 25_050 },
  ]
  assert.deepEqual(totalsByCurrency(pockets), [{ currency: 'THB', total: 35_050 }])
})

test('mixed currencies give one total each, never a sum', () => {
  const pockets = [
    { currency: 'THB', total: 10_000 },
    { currency: 'JPY', total: 500_000 },
    { currency: 'THB', total: 25_050 },
  ]
  assert.deepEqual(totalsByCurrency(pockets), [
    { currency: 'THB', total: 35_050 },
    { currency: 'JPY', total: 500_000 },
  ])
})

test('no pockets give no totals', () => {
  assert.deepEqual(totalsByCurrency([]), [])
})

test('a currency is an ISO 4217 code the platform knows', () => {
  for (const code of ['THB', 'USD', 'JPY', 'CHF', 'KWD']) assert.equal(isCurrency(code), true)
  for (const code of ['', 'thb', 'BAHT', 'XYZ', '฿', 'TH']) assert.equal(isCurrency(code), false)
})

test('the instance default currency falls back to USD when unset or unknown', () => {
  assert.equal(defaultCurrency('JPY'), 'JPY')
  assert.equal(defaultCurrency(' thb '), 'THB')
  assert.equal(defaultCurrency(undefined), 'USD')
  assert.equal(defaultCurrency(''), 'USD')
  assert.equal(defaultCurrency('BAHT'), 'USD')
})

test('the currency symbol is the one formatted amounts use', () => {
  for (const locale of ['en-GB', 'th-TH']) {
    assert.equal(currencySymbol('THB', locale), '฿')
    assert.equal(currencySymbol('USD', locale), '$')
    assert.equal(currencySymbol('JPY', locale), '¥')
    assert.equal(currencySymbol('CHF', locale), 'CHF')
  }
})

test('an amount field keeps 7 digits before the point and 2 after', () => {
  assert.equal(typedAmount('12345678'), '1234567')
  assert.equal(typedAmount('12.345'), '12.34')
  assert.equal(typedAmount('1.2.3'), '1.23')
  assert.equal(typedAmount('฿1,200 x'), '1200')
  assert.equal(typedAmount('.5'), '.5')
})

test('sums keep + and cap each term', () => {
  assert.equal(typedAmount('120+45.678', true), '120+45.67')
  assert.equal(typedAmount('99999999+1', true), '9999999+1')
  assert.equal(typedAmount('120+45'), '12045')
})

test('sums keep − × ÷ too, typed from a keyboard as - * / x', () => {
  assert.equal(typedAmount('450-50', true), '450−50')
  assert.equal(typedAmount('35*4', true), '35×4')
  assert.equal(typedAmount('35x4', true), '35×4')
  assert.equal(typedAmount('35X4', true), '35×4')
  assert.equal(typedAmount('900/3', true), '900÷3')
  assert.equal(typedAmount('100−20×3÷2', true), '100−20×3÷2')
  assert.equal(typedAmount('12345678×99999999', true), '1234567×9999999')
  assert.equal(typedAmount('35x4'), '354')
})

test('an operator typed after another takes its place, and none can come first', () => {
  assert.equal(typedAmount('35*4-x', true), '35×4×')
  assert.equal(typedAmount('+-5', true), '5')
})

test('nothing above what Pao can store parses', () => {
  assert.equal(parseAmount('20000000', 'USD'), maxAmount)
  assert.equal(parseAmount('20000000.01', 'USD'), null)
  assert.equal(parseAmount('9999999+9999999+9999999', 'USD'), null)
})
