import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Apple Music 专辑推荐",
  description: "基于 iTunes Search API 的专辑搜索与推荐"
};

export default function RootLayout({
  children
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN" className="dark">
      <body className="min-h-screen bg-background text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}
