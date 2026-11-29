"use client";

import { SHORTCUTS } from "@/lib/shortcuts";
import { SettingsPage, Section, Row } from "@/components/settings";
import { ShortcutKeys } from "@/components/ui/shortcut-keys";

export function HotkeysSettings() {
  return (
    <SettingsPage
      title="Hotkeys"
      description="Every keyboard shortcut in Mindmap."
    >
      {SHORTCUTS.map((g) => (
        <Section key={g.group} title={g.group}>
          {g.shortcuts.map((s) => (
            <Row key={`${g.group}-${s.label}`} label={s.label} hint={s.hint}>
              <ShortcutKeys shortcut={s} size="md" />
            </Row>
          ))}
        </Section>
      ))}
    </SettingsPage>
  );
}
