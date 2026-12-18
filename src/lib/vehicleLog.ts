import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import templateUrl from '../assets/vehicle-log.xlsx?url'
import type { Visit } from './db'
import { fileDay, isValidTime } from './format'
import { visitsFor } from './records'

const FIRST_ROW = 3
const LAST_TEMPLATE_ROW = 250
// The template has General formatting in most time cells. Reuse its
// existing time styles, with a matching variant for the bottom border.
const BOTTOM_TIME_STYLE = 75
const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

function escapeXml(value: string) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function excelDate(day: string) {
  return Date.parse(day) / 86_400_000 + 25_569
}

function minutes(time: string) {
  const [hours, mins] = time.split(':').map(Number)
  return hours * 60 + mins
}

function timeCell(time: string) {
  return isValidTime(time) ? { value: minutes(time) / 1440 } : {}
}

function writeCell(xml: string, address: string, cell: { value?: string | number; formula?: string; style?: number } = {}) {
  const pattern = new RegExp(`<c r="${address}" s="(\\d+)"[^>]*?(?:\\/>|>.*?<\\/c>)`)
  return xml.replace(pattern, (_, style: string) => {
    const tag = `<c r="${address}" s="${cell.style ?? style}"`
    const { value, formula } = cell
    if (formula) {
      const cached = value === undefined ? ' t="str"' : ''
      return `${tag}${cached}><f>${escapeXml(formula)}</f><v>${value ?? ''}</v></c>`
    }
    if (typeof value === 'number') return `${tag}><v>${value}</v></c>`
    if (value) return `${tag} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`
    return `${tag}/>`
  })
}

function fillRow(rowXml: string, row: number, visit: Visit | undefined, lastRow: number) {
  const complete = visit && isValidTime(visit.timeIn) && isValidTime(visit.timeOut)
  const timeStyle = row === lastRow ? BOTTOM_TIME_STYLE : row <= 8 ? 17 : 64
  const values = [
    { value: visit ? String(row - 2).padStart(2, '0') : '' },
    { value: visit ? excelDate(visit.day) : undefined },
    { value: visit?.company },
    { value: visit?.toSee },
    { ...timeCell(visit?.timeIn ?? ''), style: timeStyle },
    { value: visit?.reg },
    { ...timeCell(visit?.timeOut ?? ''), style: timeStyle },
    {
      formula: `IF(COUNT(F${row},H${row})<2,"",(H${row}-F${row})*24)`,
      value: complete ? (minutes(visit.timeOut) - minutes(visit.timeIn)) / 60 : undefined,
    },
    { value: visit?.vehicleType },
    { value: visit?.vehicleMake },
  ]
  return values.reduce((xml, cell, index) => writeCell(xml, `${'BCDEFGHIJK'[index]}${row}`, cell), rowXml)
}

function renumberRow(xml: string, from: number, to: number) {
  return xml.replace(`<row r="${from}"`, `<row r="${to}"`)
    .replace(new RegExp(`(<c r="[A-Z]+)${from}"`, 'g'), (_, prefix: string) => `${prefix}${to}"`)
}

function fillLog(xml: string, visits: Visit[], lastRow: number) {
  const extraRows = lastRow - LAST_TEMPLATE_ROW
  const bodyRow = xml.match(/<row r="10"[^>]*>.*?<\/row>/)?.[0]
  if (!bodyRow) throw new Error('The vehicle log template is missing its entry rows.')

  return xml.replace(/<row r="(\d+)"[^>]*>.*?<\/row>/g, (rowXml, number: string) => {
    const row = Number(number)
    if (row < FIRST_ROW) return rowXml
    if (row > LAST_TEMPLATE_ROW) return extraRows ? renumberRow(rowXml, row, row + extraRows) : rowXml
    if (row === LAST_TEMPLATE_ROW && extraRows) {
      const extra = Array.from({ length: extraRows }, (_, i) => {
        const next = row + i
        return fillRow(renumberRow(bodyRow, 10, next), next, visits[next - FIRST_ROW], lastRow)
      })
      return extra.join('') + fillRow(renumberRow(rowXml, row, lastRow), lastRow, visits[lastRow - FIRST_ROW], lastRow)
    }
    return fillRow(rowXml, row, visits[row - FIRST_ROW], lastRow)
  }).replace(/J3:J250/g, `J3:J${lastRow}`)
    .replace(/(<dimension ref="[A-Z]+\d+:[A-Z]+)(\d+)"/, (_, prefix: string, end: string) =>
      `${prefix}${Number(end) + extraRows}"`)
}

function fillSummary(xml: string, visits: Visit[], days: string[], lastRow: number) {
  const types = visits.map((visit) => visit.vehicleType?.toLowerCase() ?? '')
  const counts = [
    visits.length,
    types.filter((type) => type.startsWith('hgv')).length,
    types.filter((type) => type.startsWith('van')).length,
    types.filter((type) => type === 'car' || type === 'car (est.)').length,
    types.filter((type) => type.startsWith('car or van')).length,
    types.filter((type) => /^(motorbike|tractor|quad)/.test(type)).length,
  ]

  let sheet = xml.replace(/<c r="C(\d+)" s="(\d+)"><f>(.*?)<\/f><v>.*?<\/v><\/c>/g,
    (cell, row: string, style: string, formula: string) => {
      const index = Number(row) - 5
      if (index < 0 || index >= counts.length) return cell
      return `<c r="C${row}" s="${style}"><f>${formula.replace(/([GJ])250/g, `$1${lastRow}`)}</f><v>${counts[index]}</v></c>`
    })
  for (const row of [11, 12, 13]) sheet = writeCell(sheet, `C${row}`)
  sheet = writeCell(sheet, 'E5', { value: excelDate(days[0]) })
  return writeCell(sheet, 'I5', { value: excelDate(days[days.length - 1]) })
}

/** Patch the original XLSX so Excel drawings, styles, and printer settings survive export. */
export function fillVehicleLogTemplate(template: Uint8Array, visits: Visit[], days: string[]) {
  if (!days.length) throw new Error('Select at least one day to export.')
  const sorted = [...visits].sort((a, b) => a.day.localeCompare(b.day) || a.createdAt - b.createdAt)
  const lastRow = Math.max(LAST_TEMPLATE_ROW, sorted.length + FIRST_ROW - 1)
  if (lastRow + 352 > 1_048_576) throw new Error('Select a shorter date range for Excel export.')
  const archive = unzipSync(template)
  const edit = (name: string, update: (xml: string) => string) => {
    if (!archive[name]) throw new Error('The vehicle log template is incomplete.')
    archive[name] = strToU8(update(strFromU8(archive[name])))
  }
  edit('xl/worksheets/sheet1.xml', (xml) => fillSummary(xml, sorted, [...days].sort(), lastRow))
  edit('xl/worksheets/sheet2.xml', (xml) => fillLog(xml, sorted, lastRow))
  edit('xl/tables/table1.xml', (xml) => xml.replace(/C2:K250/g, `C2:K${lastRow}`)
    .replace('SUM(H3-F3)*24', 'IF(COUNT(F3,H3)&lt;2,"",(H3-F3)*24)'))
  edit('xl/styles.xml', (xml) => xml.replace(/<cellXfs count="75">(.*?)<\/cellXfs>/, (_, styles: string) => {
    const entries = styles.match(/<xf\b[^>]*?(?:\/>|>.*?<\/xf>)/g)
    if (!entries || entries.length !== BOTTOM_TIME_STYLE) throw new Error('The vehicle log styles are incomplete.')
    const bottomTime = entries[71].replace('numFmtId="0"', 'numFmtId="20" applyNumberFormat="1"')
    return `<cellXfs count="${BOTTOM_TIME_STYLE + 1}">${styles}${bottomTime}</cellXfs>`
  }))
  delete archive['xl/calcChain.xml']
  edit('xl/_rels/workbook.xml.rels', (xml) => xml.replace(/<Relationship\b[^>]*Target="calcChain\.xml"[^>]*\/>/, ''))
  edit('[Content_Types].xml', (xml) => xml.replace(/<Override\b[^>]*PartName="\/xl\/calcChain\.xml"[^>]*\/>/, ''))
  return zipSync(archive, { level: 6 })
}

export async function prepareVehicleLog(days: string[]) {
  const chosen = [...new Set(days)].sort()
  const [response, records] = await Promise.all([fetch(templateUrl), Promise.all(chosen.map((day) => visitsFor(day)))])
  if (!response.ok) throw new Error('Could not load the vehicle log template.')
  const visits = records.flat()
  if (!visits.length) throw new Error('There are no visits to export for the selected days.')
  const workbook = fillVehicleLogTemplate(new Uint8Array(await response.arrayBuffer()), visits, chosen)
  const from = fileDay(chosen[0])
  const date = chosen.length === 1 ? from : `${from}_to_${fileDay(chosen[chosen.length - 1])}`
  const file = new File([workbook], `628_Vehicle_Log_${date}.xlsx`, { type: MIME })
  return { file, visitCount: visits.length }
}
