"use client"

import { useCallback, useEffect, useState } from "react"
import { api, send } from "./client"
import { Now, nowET } from "./service"
import type { ServiceData, SheetSession } from "./types"

export type ServicePayload = {
  isAdmin: boolean
  meId: string
  meName: string
  people: { id: string; name: string; role: string }[]
  sheet: { connected: true; fetchedAt: string } | { connected: false; message: string; fetchedAt: string }
  sessions: SheetSession[]
  attendance: never[] // attendance has its own page
  schedule: { date: string; title: string }[]
  service: ServiceData
}

/** Loads the service-hours / attendance data, refreshes it every 30 seconds, and keeps "now" current. */
export function useService() {
  const [data, setData] = useState<ServicePayload | null>(null)
  const [error, setError] = useState("")
  const [now, setNow] = useState<Now>(() => nowET())
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    setRefreshing(true)
    try { setData(await api<ServicePayload>("/api/service")); setError("") }
    catch (e) { setError((e as Error).message) }
    finally { setRefreshing(false) }
  }, [])

  useEffect(() => {
    void load()
    const poll = setInterval(() => { if (!document.hidden) void load() }, 30_000)
    const tick = setInterval(() => setNow(nowET()), 15_000)
    return () => { clearInterval(poll); clearInterval(tick) }
  }, [load])

  /** Sends one action to the server, then reloads. Throws the server's message so the caller can show it. */
  const act = useCallback(async (body: Record<string, unknown>) => {
    await api("/api/service", send("POST", body))
    await load()
  }, [load])

  return { data, error, now, load, act, refreshing }
}

/** Wraps `act` with a busy flag and the server's error message. */
export function useRunner(act: (body: Record<string, unknown>) => Promise<void>) {
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)
  const run = useCallback(async (body: Record<string, unknown>) => {
    setErr(""); setBusy(true)
    try {
      await act(body)
      return true
    }
    catch (e) { setErr((e as Error).message); return false }
    finally { setBusy(false) }
  }, [act])
  return { err, busy, run, setErr }
}
