import { describe, expect, it } from 'vitest'
import { RecordsDb } from './db'
import { importCars, looksLikeReg, masterRows, mergeSheets, parseMasterRows, sheetsToRead } from './master'

describe('master list import', () => {
  it('reads the columns described for the master sheet', () => {
    const rows = [
      ['Registration', 'First name', 'Last name', 'Company', 'Company to see', 'Time in', 'Time out'],
      ['dn75 wae', 'Tom', '', 'Spencer', 'Spencer', '7:00', '17:00'],
      ['LB23YJN', '//', '', '//', 'Spencer', null, null],
      [null, null, null, null, null, null, null],
    ]
    const r = parseMasterRows(rows)
    expect(r.cars).toEqual([
      { reg: 'DN75WAE', company: 'Spencer', toSee: 'Spencer' },
      { reg: 'LB23YJN', company: '', toSee: 'Spencer' },
    ])
    expect(r.skipped).toBe(0)
    expect(r.columns.toSee).toBe('Company to see')
  })

  it('finds the heading row below a title', () => {
    const rows = [['Master list'], [], ['Reg', 'Name', 'Company'], ['GK23XHX', 'Lewis Grey', 'Spencer']]
    expect(parseMasterRows(rows).cars[0]).toEqual({ reg: 'GK23XHX', company: 'Spencer', toSee: '' })
  })

  it('reports rows with no registration and duplicates', () => {
    const rows = [['Registration', 'Company'], ['', 'Ghost'], ['AA11AAA', 'One'], ['aa11 aaa', 'Two']]
    const r = parseMasterRows(rows)
    expect(r.skipped).toBe(1)
    expect(r.duplicates).toEqual(['AA11AAA'])
    expect(r.cars).toEqual([{ reg: 'AA11AAA', company: 'Two', toSee: '' }])
  })

  it('reads a daily sheet: title rows, the total row is not a car', () => {
    const rows = [
      ['Date: 03 November 2026', null, null, null, null, null, null],
      ['Bannold Drove Crossing - Vehicle Records', null, null, null, null, null, null],
      ['First Name', 'Last name', 'Company', 'To see', 'Time in', 'Time out', 'Registration'],
      ['Tom', 'Ankrett', 'Spencer', 'Spencer', new Date(0), null, 'DN75WAE'],
      ['Paul', null, 'Ace plant', 'Spencer', null, null, 'P25 ACE'],
      ['Total people on site today', null, null, null, null, null, 37],
    ]
    const r = parseMasterRows(rows)
    expect(r.cars.map((c) => c.reg)).toEqual(['DN75WAE', 'P25ACE'])
    expect(r.skipped).toBe(0)
  })

  it('only accepts things shaped like registrations', () => {
    for (const ok of ['DN75WAE', 'M9UTV', 'WI8JRG', 'P25ACE', 'K23ADH', 'GIJPN']) expect(looksLikeReg(ok)).toBe(true)
    for (const bad of ['37', '', 'ABCDEFGH12']) expect(looksLikeReg(bad)).toBe(false)
  })

  it('combines daily sheets, newest filled-in detail wins', () => {
    const oct = parseMasterRows([
      ['Name', 'Company', 'To see', 'Registration'],
      ['Tom brown', 'Spencer', 'Spencer', 'FN24OET'],
      ['Thomas', 'GCP', 'Spencer', 'K23ADH'],
      ['Old', 'Gone', 'Spencer', 'OLD11AA'],
    ]).cars
    const nov2 = parseMasterRows([
      ['First Name', 'Last name', 'Company', 'To see', 'Registration'],
      ['Tom', 'Brown', 'New Company', 'Delivery', 'FN24OET'],
      ['Thomas', 'Fitzpatrick', 'Updated Company', 'Spencer', 'K23ADH'],
    ]).cars
    const nov3 = parseMasterRows([
      ['First Name', 'Last name', 'Company', 'To see', 'Registration'],
      ['Thomas', null, '', 'Delivery', 'K23ADH'],
    ]).cars
    const merged = mergeSheets([oct, nov2, nov3])
    expect(merged.map((c) => c.reg)).toEqual(['FN24OET', 'K23ADH', 'OLD11AA'])
    expect(merged.find((c) => c.reg === 'FN24OET')).toMatchObject({ company: 'New Company', toSee: 'Delivery' })
    // A blank company on the newest sheet keeps the previously supplied company.
    expect(merged.find((c) => c.reg === 'K23ADH')).toMatchObject({ company: 'Updated Company', toSee: 'Delivery' })
  })

  it('reads only the "Master" sheet when there is one', () => {
    const book = [{ sheet: 'Master' }, { sheet: 'Check these' }, { sheet: 'Changes made' }]
    expect(sheetsToRead(book).map((s) => s.sheet)).toEqual(['Master'])
    const daily = [{ sheet: '20 Oct 2026' }, { sheet: '21 Oct 2026' }]
    expect(sheetsToRead(daily)).toEqual(daily)
  })

  it('ignores extra columns such as Days seen and Last seen', () => {
    const rows = [
      ['Registration', 'First name', 'Last name', 'Company', 'To see', 'Days seen', 'Last seen'],
      ['DN75WAE', 'Tom', 'Ankrett', 'Spencer', 'Spencer', 24, '3 Nov 2026'],
    ]
    expect(parseMasterRows(rows).cars).toEqual([
      { reg: 'DN75WAE', company: 'Spencer', toSee: 'Spencer' },
    ])
  })

  it('explains when there is no registration column', () => {
    expect(() => parseMasterRows([['Name', 'Company']])).toThrow(/Registration/)
  })

  it('import updates known cars and keeps cars added on the phone', async () => {
    const db = new RecordsDb(`test-${Math.random()}`)
    await db.cars.put({ reg: 'NEW1', company: '', toSee: '', updatedAt: 1 })
    await db.cars.put({ reg: 'OLD1', company: '', toSee: '', updatedAt: 1 })
    const res = await importCars([
      { reg: 'OLD1', company: 'Updated', toSee: '' },
      { reg: 'FILE1', company: '', toSee: '' },
    ], db)
    expect(res).toEqual({ added: 1, updated: 1 })
    expect((await db.cars.toArray()).map((c) => c.reg).sort()).toEqual(['FILE1', 'NEW1', 'OLD1'])
    expect((await db.cars.get('OLD1'))!.company).toBe('Updated')
  })

  it('exports the master list with a heading row', () => {
    const rows = masterRows([{ reg: 'B1', company: '', toSee: '' }, { reg: 'A1', company: '', toSee: '' }])
    expect(rows[0]).toEqual(['Registration', 'Company', 'To see', 'Vehicle Type', 'DVLA Make'])
    expect(rows.slice(1).map((r) => r[0])).toEqual(['A1', 'B1'])
  })
})
