import { WhatsNew } from "./WhatsNew";
import { PortLinkSettings } from "./PortLinkSettings";
import { compactLayoutCodec } from "./lib/inbox-preference-codecs";
import { readStorageRaw } from "./lib/storage-codec";
import { STORAGE_KEYS } from "./lib/storage-keys";
import { usePersistedPreference } from "./lib/use-persisted-preference";
import { ChoiceDropdownSetting, SettingsSection, type SaveStatus } from "./settings-ui";

export function DeviceSettings({ status, onSave }: { status?: SaveStatus; onSave: (saved: boolean) => void }) {
  const key = STORAGE_KEYS.compactLayout.key;
  const [layout, setLayout] = usePersistedPreference(key, compactLayoutCodec);
  return (
    <SettingsSection title="This device" status={status}>
      <ChoiceDropdownSetting
        label="Compact row layout"
        value={layout}
        options={[
          { key: "shared", title: "Shared setting", description: "Use the shared project name setting." },
          { key: "icons", title: "Icons only", description: "Replace project names with icons on a single line." },
          {
            key: "two-lines",
            title: "Two lines",
            description: "Keep the title on one line with project and actions below.",
          },
        ]}
        onChange={(value) => {
          setLayout(value);
          onSave(readStorageRaw(key) === compactLayoutCodec.encode(value));
        }}
      />
      <PortLinkSettings onSaved={() => onSave(true)} />
      <WhatsNew placement="settings" />
    </SettingsSection>
  );
}
