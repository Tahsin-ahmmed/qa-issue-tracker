import { describe, expect, it } from 'vitest'
import { toCsv, toCsvValue } from './csv'

describe('csv', () => {
  it('quotes values with separators and quotes', () => {
    expect(toCsvValue('a,b')).toBe('"a,b"')
    expect(toCsvValue('say "hi"')).toBe('"say ""hi"""')
    expect(toCsvValue(['x', 'y'])).toBe('x; y')
    expect(toCsvValue(null)).toBe('')
  })
  it('neutralizes spreadsheet formula injection', () => {
    expect(toCsvValue('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(toCsvValue('+1')).toBe("'+1")
  })
  it('joins rows with CRLF', () => {
    expect(toCsv(['A', 'B'], [[1, 2]])).toBe('A,B\r\n1,2')
  })
})
