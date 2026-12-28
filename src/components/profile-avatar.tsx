"use client";
import Image from "next/image";
import { useState } from "react";

export default function ProfileAvatar({ id, path, name, className = "" }: { id: string; path?: string | null; name: string; className?: string }) {
  const [failed, setFailed] = useState("");
  const version = path ?? "";
  return <span className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-soft font-bold text-accent ${className}`}>
    {version && failed !== version
      ? <Image src={`/api/profile-photo/${id}?v=${encodeURIComponent(version)}`} alt={`Profile photo of ${name}`} width={112} height={112} unoptimized className="h-full w-full object-cover" onError={() => setFailed(version)} />
      : name.trim().charAt(0).toUpperCase()}
  </span>;
}
