"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Disc3, Plus, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type AlbumResult = {
  collectionId: number;
  collectionName: string;
  artistName: string;
  artworkUrl100: string;
  releaseDate: string;
  trackCount: number;
  primaryGenreName: string;
};

export default function HomePage() {
  const [query, setQuery] = useState("");
  const [albums, setAlbums] = useState<AlbumResult[]>([]);
  const [selectedAlbums, setSelectedAlbums] = useState<AlbumResult[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [streamText, setStreamText] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState("");
  const [recommendedSeeds, setRecommendedSeeds] = useState<
    { title: string; artist: string }[]
  >([]);
  const [recommendedCards, setRecommendedCards] = useState<
    {
      title: string;
      artist: string;
      genre: string;
      artworkUrl100: string;
      collectionViewUrl: string;
    }[]
  >([]);
  const queueRef = useRef("");
  const [status, setStatus] = useState<"idle" | "loading" | "error">(
    "idle"
  );
  const [message, setMessage] = useState("");

  const displayText = useMemo(() => {
    return streamText
      .replace(/RECOMMEND_START:[\s\S]*?:RECOMMEND_END/g, "")
      .trim();
  }, [streamText]);

  useEffect(() => {
    if (!dialogOpen) {
      queueRef.current = "";
      setStreamText("");
      setStreamError("");
      setIsStreaming(false);
      setRecommendedSeeds([]);
      setRecommendedCards([]);
      return;
    }
    const interval = setInterval(() => {
      if (!queueRef.current) return;
      const slice = queueRef.current.slice(0, 2);
      queueRef.current = queueRef.current.slice(2);
      setStreamText((prev) => prev + slice);
    }, 24);
    return () => clearInterval(interval);
  }, [dialogOpen]);

  const searchAlbums = useCallback(async (term: string) => {
    setStatus("loading");
    setMessage("");
    try {
      const response = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=album&limit=200`
      );
      if (!response.ok) {
        throw new Error("request failed");
      }
      const data = (await response.json()) as { results?: AlbumResult[] };
      const results = data.results ?? [];
      setAlbums(results);
      if (!results.length) {
        setMessage("没有找到匹配的专辑，请换个关键词试试。");
      }
      setStatus("idle");
    } catch (error) {
      setStatus("error");
      setMessage("搜索失败，请稍后再试。");
    }
  }, []);

  const handleRecommend = useCallback(async () => {
    if (!selectedAlbums.length) return;
    setDialogOpen(true);
    setStreamText("");
    setStreamError("");
    queueRef.current = "";
    setRecommendedSeeds([]);
    setRecommendedCards([]);
    setIsStreaming(true);
    try {
      const response = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selectedAlbums })
      });
      if (!response.ok) {
        const errorBody = await response.json();
        setStreamError(errorBody?.error ?? "推荐服务暂时不可用。");
        setIsStreaming(false);
        return;
      }
      const reader = response.body?.getReader();
      if (!reader) {
        setStreamError("未能读取响应内容。");
        setIsStreaming(false);
        return;
      }
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        queueRef.current += decoder.decode(value, { stream: true });
      }
      setIsStreaming(false);
    } catch {
      setStreamError("推荐服务调用失败，请稍后再试。");
      setIsStreaming(false);
    }
  }, [selectedAlbums]);

  useEffect(() => {
    const match = streamText.match(
      /RECOMMEND_START:([\s\S]*?):RECOMMEND_END/
    );
    if (!match || recommendedSeeds.length) {
      return;
    }
    const items = match[1]
      .split("|")
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 3)
      .map((item) => {
        const parts = item.split(/\s*-\s*/);
        const title = parts[0]?.trim() ?? item;
        const artist = parts.slice(1).join(" - ").trim() || "未知艺人";
        return { title, artist };
      });
    if (items.length) {
      setRecommendedSeeds(items);
    }
  }, [recommendedSeeds.length, streamText]);

  useEffect(() => {
    if (!recommendedSeeds.length) {
      setRecommendedCards([]);
      return;
    }
    let active = true;
    const fetchCards = async () => {
      const results = await Promise.all(
        recommendedSeeds.map(async (album) => {
          try {
            const term = `${album.title} ${album.artist}`.trim();
            const response = await fetch(
              `https://itunes.apple.com/search?term=${encodeURIComponent(
                term
              )}&entity=album&limit=1`
            );
            if (!response.ok) {
              return {
                title: album.title,
                artist: album.artist,
                genre: "未知流派",
              artworkUrl100: "",
              collectionViewUrl: ""
              };
            }
            const data = (await response.json()) as {
              results?: {
                artworkUrl100?: string;
                primaryGenreName?: string;
                artistName?: string;
                collectionName?: string;
              collectionViewUrl?: string;
              }[];
            };
            const result = data.results?.[0];
            return {
              title: result?.collectionName ?? album.title,
              artist: result?.artistName ?? album.artist,
              genre: result?.primaryGenreName ?? "未知流派",
            artworkUrl100: result?.artworkUrl100 ?? "",
            collectionViewUrl: result?.collectionViewUrl ?? ""
            };
          } catch {
            return {
              title: album.title,
              artist: album.artist,
              genre: "未知流派",
            artworkUrl100: "",
            collectionViewUrl: ""
            };
          }
        })
      );
      if (!active) return;
      setRecommendedCards(results);
    };
    fetchCards();
    return () => {
      active = false;
    };
  }, [recommendedSeeds]);

  return (
    <main className="min-h-screen px-6 py-16">
      <section className="mx-auto flex w-full max-w-5xl flex-col gap-10">
        <header className="flex flex-col gap-4">
          <p className="text-sm uppercase tracking-[0.3em] text-white/50">
            Apple Music Album Finder
          </p>
          <h1 className="text-3xl font-semibold text-white sm:text-4xl">
            发现下一张让你心动的专辑
          </h1>
          <p className="max-w-2xl text-base text-white/60">
            输入艺人、专辑或关键词，基于 iTunes Search API 即时搜索专辑并呈现极简卡片。
          </p>
        </header>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = query.trim();
            if (!trimmed) {
              setAlbums([]);
              setMessage("请输入搜索关键词。");
              return;
            }
            setAlbums([]);
            setMessage("");
            searchAlbums(trimmed);
          }}
          className="flex flex-col gap-4 rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="例如：Daniel Caesar、IGOR、Jazz"
            />
            <Button type="submit" className="sm:w-40">
              <Search className="h-4 w-4" />
              搜索
            </Button>
          </div>
          <div className="flex items-center gap-3 text-sm text-white/50">
            <Disc3 className="h-4 w-4" />
            最多返回 200 张专辑，实时来自 iTunes Search API
          </div>
        </form>

        {status === "loading" ? (
          <div className="flex min-h-[320px] items-center justify-center text-sm text-white/60">
            正在翻阅唱片库
          </div>
        ) : (
          <section className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {albums.map((album) => {
              const cover =
                album.artworkUrl100?.replace("100x100", "400x400") ??
                album.artworkUrl100;
              const isSelected = selectedAlbums.some(
                (item) => item.collectionId === album.collectionId
              );
              return (
                <article
                  key={album.collectionId}
                  className="group relative flex h-full flex-col gap-4 rounded-3xl border border-white/10 bg-gradient-to-b from-white/10 to-white/5 p-5 transition hover:border-white/20 hover:from-white/15"
                >
                  <button
                    type="button"
                    aria-label={isSelected ? "取消选择" : "加入选择"}
                    onClick={() =>
                      setSelectedAlbums((prev) => {
                        const exists = prev.some(
                          (item) => item.collectionId === album.collectionId
                        );
                        if (exists) {
                          return prev.filter(
                            (item) => item.collectionId !== album.collectionId
                          );
                        }
                        return [...prev, album];
                      })
                    }
                    className={
                      "absolute bottom-4 right-4 inline-flex h-9 w-9 items-center justify-center rounded-full border text-sm transition " +
                      (isSelected
                        ? "border-emerald-400/40 bg-emerald-400/20 text-emerald-300 hover:bg-emerald-400/30"
                        : "border-white/20 bg-white/10 text-white/70 hover:bg-white/20")
                    }
                  >
                    {isSelected ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                  </button>
                  <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/5">
                    <Image
                      src={cover}
                      alt={album.collectionName}
                      width={800}
                      height={800}
                      className="h-52 w-full object-cover transition duration-500 group-hover:scale-[1.02]"
                    />
                  </div>
                  <div className="flex flex-1 flex-col gap-2">
                    <h3 className="text-lg font-semibold text-white">
                      {album.collectionName}
                    </h3>
                    <p className="text-sm text-white/70">{album.artistName}</p>
                    <p className="text-xs uppercase tracking-[0.2em] text-white/40">
                      {new Date(album.releaseDate).getFullYear()} · {album.trackCount} Tracks · {album.primaryGenreName}
                    </p>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        {message ? (
          <div className="text-center text-sm text-white/60">{message}</div>
        ) : null}
      </section>

      <AnimatePresence>
        {selectedAlbums.length ? (
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: "spring", stiffness: 220, damping: 24 }}
            className="fixed inset-x-0 bottom-6 z-50 px-6"
          >
            <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-6 rounded-3xl border border-white/10 bg-black/70 p-4 backdrop-blur">
              <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden">
                <AnimatePresence>
                  {selectedAlbums.map((album) => {
                    const cover =
                      album.artworkUrl100?.replace("100x100", "200x200") ??
                      album.artworkUrl100;
                    return (
                      <motion.button
                        key={album.collectionId}
                        type="button"
                        initial={{ y: 12, opacity: 0, scale: 0.9 }}
                        animate={{ y: 0, opacity: 1, scale: 1 }}
                        exit={{ y: 12, opacity: 0, scale: 0.9 }}
                        transition={{ type: "spring", stiffness: 260, damping: 20 }}
                        onClick={() =>
                          setSelectedAlbums((prev) =>
                            prev.filter(
                              (item) => item.collectionId !== album.collectionId
                            )
                          )
                        }
                        className="group relative h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-white/5"
                      >
                        <Image
                          src={cover}
                          alt={album.collectionName}
                          width={160}
                          height={160}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      </motion.button>
                    );
                  })}
                </AnimatePresence>
              </div>

              <button
                type="button"
                onClick={handleRecommend}
                className="relative overflow-hidden rounded-full border border-white/10 bg-white/10 px-6 py-3 text-sm font-medium text-white shadow-lg shadow-black/30 transition hover:bg-white/20"
              >
                <span className="relative z-10">探索这些专辑的关联</span>
                <span className="absolute -left-10 top-1/2 h-14 w-20 -translate-y-1/2 rounded-full bg-white/20 blur-2xl opacity-60 animate-pulse" />
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {dialogOpen ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-6 backdrop-blur"
          >
            <motion.div
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 20, opacity: 0 }}
              transition={{ type: "spring", stiffness: 220, damping: 24 }}
              className="relative h-full w-full max-w-4xl overflow-hidden rounded-3xl border border-white/10 bg-black/70 p-8 text-white shadow-2xl"
            >
              <span className="absolute -left-20 top-10 h-44 w-44 rounded-full bg-white/10 blur-3xl opacity-70 animate-pulse" />
              <span className="absolute bottom-8 right-10 h-52 w-52 rounded-full bg-indigo-400/10 blur-3xl opacity-60 animate-pulse" />

              <div className="relative z-10 flex h-full flex-col gap-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-white/90">
                    编辑备注 (Editor's Notes)
                  </h2>
                  <button
                    type="button"
                    onClick={() => setDialogOpen(false)}
                    className="rounded-full border border-white/10 px-3 py-1 text-xs text-white/70 hover:bg-white/10"
                  >
                    关闭
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto pr-1">
                  {streamError ? (
                    <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-white/70">
                      {streamError}
                    </div>
                  ) : null}

                  {!streamError && isStreaming && streamText.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-4 py-16 text-sm text-white/60">
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 animate-pulse rounded-full bg-white/40" />
                        <span className="h-2 w-2 animate-pulse rounded-full bg-white/20" />
                        <span className="h-2 w-2 animate-pulse rounded-full bg-white/10" />
                      </div>
                      正在翻阅唱片库...
                    </div>
                  ) : null}

                  {displayText ? (
                    <motion.p
                      key={displayText.length}
                      initial={{ opacity: 0.4 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.5 }}
                      className="whitespace-pre-wrap text-sm leading-7 text-white/80"
                    >
                      {displayText}
                    </motion.p>
                  ) : null}

                  {recommendedCards.length ? (
                    <div className="mt-8 grid gap-4 sm:grid-cols-3">
                      {recommendedCards.map((album) => {
                        const cover = album.artworkUrl100
                          ? album.artworkUrl100.replace("100x100", "300x300")
                          : "";
                        return (
                        <button
                          key={`${album.title}-${album.artist}`}
                          type="button"
                          onClick={() => {
                            if (album.collectionViewUrl) {
                              window.open(album.collectionViewUrl, "_blank");
                            }
                          }}
                          className="rounded-2xl border border-white/10 bg-white/5 p-4 text-left transition hover:border-white/20 hover:bg-white/10"
                        >
                          <div className="mb-3 overflow-hidden rounded-xl border border-white/10 bg-white/5">
                            {cover ? (
                              <Image
                                src={cover}
                                alt={album.title}
                                width={300}
                                height={300}
                                className="h-32 w-full object-cover"
                              />
                            ) : (
                              <div className="h-32 w-full bg-white/5" />
                            )}
                          </div>
                          <div className="text-sm font-semibold text-white">
                            {album.title}
                          </div>
                          <div className="text-xs text-white/60">
                            {album.artist}
                          </div>
                          <div className="mt-1 text-xs text-white/40">
                            {album.genre}
                          </div>
                        </button>
                      )})}
                    </div>
                  ) : null}
                </div>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </main>
  );
}
