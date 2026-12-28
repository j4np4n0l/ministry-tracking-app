"use client";

import { useRef } from "react";
import BackupSettings, { type BackupHandle } from "./backup-settings";
import RestoreSettings from "./restore-settings";

export default function BackupWorkspace() {
  const backup = useRef<BackupHandle>(null);
  return <>
    <BackupSettings ref={backup} />
    <RestoreSettings safetyBackup={passphrase => backup.current?.safetyBackup(passphrase) ?? Promise.resolve(false)} />
  </>;
}
