"use client"

import { useEffect } from "react"

/**
 * On phones the tables turn into stacked cards (see globals.css). The cards need each cell's column name,
 * so this copies the header text onto every cell as data-label. Runs for every table on every dashboard page.
 */
export default function MobileTables() {
  useEffect(() => {
    const label = () => {
      document.querySelectorAll<HTMLTableElement>("table.table").forEach((t) => {
        const heads = [...t.querySelectorAll("thead th")].map((h) => (h.textContent ?? "").trim())
        t.querySelectorAll("tbody tr").forEach((tr) => {
          let col = 0
          tr.querySelectorAll<HTMLTableCellElement>("td").forEach((td) => {
            const want = td.colSpan > 1 ? "" : heads[col] ?? ""
            if (td.dataset.label !== want) td.dataset.label = want
            col += td.colSpan || 1
          })
        })
      })
    }
    let raf = 0
    const run = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(label) }
    run()
    const mo = new MutationObserver(run)
    mo.observe(document.body, { childList: true, subtree: true })
    return () => { mo.disconnect(); cancelAnimationFrame(raf) }
  }, [])
  return null
}
