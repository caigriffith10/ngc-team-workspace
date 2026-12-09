"use client"

import { useCallback, useEffect, useState } from "react"
import { api, send } from "./client"
import { Now, nowET } from "./service"
import type { ServiceData, SheetAtt, SheetSession } from "./types"

export type ServicePayload = {
  isAdmin: boolean
  canManageAtt: boolean // admin, or a role with "Manage attendance"
  canManageHours: boolean // admin, or a role with "Propose service hour changes" (changes go to an admin first)
  meId: string
  people: { id: string; name: string; role: string }[]
  sheet: { connected: true; fetchedAt: string } | { connected: false; message: string; fetchedAt: string }
  sessions: SheetSession[]
  attendance: SheetAtt[]
  schedule: { date: string; title: string }[]
  service: ServiceData
}

/** Loads the service-hours / attendance data, refreshes it every 30 seconds, and keeps "now" ticking so open sessions count up live. */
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
    const res = await api<{ proposed?: boolean }>("/api/service", send("POST", body))
    await load()
    window.dispatchEvent(new Event("ngc:notify")) // the bell recounts what is waiting
    return res
  }, [load])

  return { data, error, now, load, act, refreshing }
}

/** Wraps `act` with a busy flag, the server's error message, and an "info" line when a Senior Lead's change was sent to an admin. */
export function useRunner(act: (body: Record<string, unknown>) => Promise<{ proposed?: boolean }>) {
  const [err, setErr] = useState("")
  const [info, setInfo] = useState("")
  const [busy, setBusy] = useState(false)
  const run = useCallback(async (body: Record<string, unknown>) => {
    setErr(""); setInfo(""); setBusy(true)
    try {
      const res = await act(body)
      if (res?.proposed) setInfo("Sent to an admin for approval. Nothing changes for the volunteer until they approve it. You can cancel it under \"My hours edit requests\" while it is waiting.")
      return true
    }
    catch (e) { setErr((e as Error).message); return false }
    finally { setBusy(false) }
  }, [act])
  return { err, info, busy, run, setErr }
}
