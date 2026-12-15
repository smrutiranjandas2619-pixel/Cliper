import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { fetchUserHistory } from "../lib/api";
import { useAuth } from "./AuthContext";
import type { ClipHistoryEntry } from "../types/clip";

interface HistoryContextValue {
  history: ClipHistoryEntry[];
  addHistoryEntry: (entry: ClipHistoryEntry) => void;
  refreshHistory: () => Promise<void>;
  clearHistory: () => void;
}

const HistoryContext = createContext<HistoryContextValue | undefined>(undefined);

export function HistoryProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [history, setHistory] = useState<ClipHistoryEntry[]>(() => {
    try {
      const raw = localStorage.getItem("cliper_history");
      return raw ? (JSON.parse(raw) as ClipHistoryEntry[]) : [];
    } catch {
      return [];
    }
  });

  const refreshHistory = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetchUserHistory();
      const mapped: ClipHistoryEntry[] = res.history.map((item) => ({
        jobId: item.job_id,
        videoTitle: item.video_title,
        videoId: item.video_id,
        thumbnail: item.thumbnail,
        format: item.format,
        quality: item.quality,
        createdAt: item.created_at,
        expiresAt: item.expires_at,
        results: item.results ?? [],
        zipDownloadUrl: item.zip_download_url,
      }));
      setHistory(mapped);
    } catch {
      // keep local history fallback
    }
  }, [user]);

  useEffect(() => {
    refreshHistory();
  }, [refreshHistory]);

  useEffect(() => {
    localStorage.setItem("cliper_history", JSON.stringify(history));
  }, [history]);

  const addHistoryEntry = (entry: ClipHistoryEntry) => {
    setHistory((prev) => [entry, ...prev.filter((item) => item.jobId !== entry.jobId)].slice(0, 50));
  };

  const clearHistory = () => setHistory([]);

  return (
    <HistoryContext.Provider value={{ history, addHistoryEntry, refreshHistory, clearHistory }}>
      {children}
    </HistoryContext.Provider>
  );
}

export function useHistory() {
  const ctx = useContext(HistoryContext);
  if (!ctx) throw new Error("useHistory must be used within HistoryProvider");
  return ctx;
}
