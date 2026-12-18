import { readFileSync } from 'node:fs'
import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { Visit } from './db'
import { fillVehicleLogTemplate } from './vehicleLog'

const template = readFileSync(new URL('../assets/vehicle-log.xlsx', import.meta.url))
const day = '2027-01-04'
const visit: Visit = {
  id: 1, createdAt: 1, day, reg: 'QA99XYZ', company: 'A & B <Logistics>', toSee: 'Delivery',
  timeIn: '08:15', timeOut: '18:00', vehicleType: 'HGV', vehicleMake: 'DAF',
}

describe('628 vehicle log template', () => {
  it('keeps both worksheets and the original artwork and printer settings', () => {
    const original = unzipSync(template)
    const output = unzipSync(fillVehicleLogTemplate(template, [visit, {
      ...visit, id: 2, createdAt: 2, reg: 'AB12CDE', timeOut: '',
    }], [day]))
    for (const part of ['xl/drawings/drawing1.xml', 'xl/printerSettings/printerSettings1.bin',
      'xl/printerSettings/printerSettings2.bin', 'xl/workbook.xml']) {
      expect(output[part]).toEqual(original[part])
    }
    const log = strFromU8(output['xl/worksheets/sheet2.xml'])
    const summary = strFromU8(output['xl/worksheets/sheet1.xml'])
    expect(log).toContain('A &amp; B &lt;Logistics&gt;')
    expect(log).toContain('<v>9.75</v>')
    expect(log).toMatch(/<c r="H4" s="\d+"\/>/)
    expect(log).toMatch(/<c r="G5" s="\d+"\/>/)
    expect(summary).toMatch(/<c r="C5"[^>]*><f>.*?<\/f><v>2<\/v>/)
    expect(summary).toMatch(/<c r="I5"[^>]*><v>46391<\/v>/)
    expect(summary).not.toContain('#REF!')
  })

  it('extends the table, summary formulas, validation, and duration past row 250', () => {
    const visits = Array.from({ length: 249 }, (_, id) => ({ ...visit, id, reg: `TEST${id}` }))
    const output = unzipSync(fillVehicleLogTemplate(template, visits, [day]))
    const log = strFromU8(output['xl/worksheets/sheet2.xml'])
    expect(log).toMatch(/<c r="G251"[^>]*><is><t[^>]*>TEST248<\/t>/)
    expect(log).toContain('COUNT(F251,H251)')
    expect(log).toContain('sqref="J3:J251"')
    expect(strFromU8(output['xl/tables/table1.xml'])).toContain('ref="C2:K251"')
    expect(strFromU8(output['xl/worksheets/sheet1.xml'])).toContain('G3:G251')
  })
})
