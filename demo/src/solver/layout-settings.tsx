import * as React from 'react';

import Segmented from '../components/segmented';
import pageStyles from '../components/demo-page.module.css';

import { defaultLayoutSettings } from './solution';
import type { LayoutSettings } from './solution';
import styles from './layout-settings.module.css';

type Props = {
  readonly settings: LayoutSettings;
  readonly onChange: (settings: LayoutSettings) => void;
};

/**
 * Design exploration: picks how the All steps view lays out notes and
 * expanded steps.
 */
const LayoutSettingsPanel = ({
  settings,
  onChange,
}: Props): React.ReactElement => {
  const set = <K extends keyof LayoutSettings>(
    key: K,
    value: LayoutSettings[K],
  ): void => onChange({ ...settings, [key]: value });

  return (
    <section className={pageStyles.panel} aria-labelledby="layout-title">
      <div className={styles.header}>
        <h3 id="layout-title" className={pageStyles.kicker}>
          Layout settings (exploration)
        </h3>
        <button
          type="button"
          className={styles.reset}
          onClick={() => onChange(defaultLayoutSettings)}
        >
          Reset
        </button>
      </div>
      <div className={styles.fields}>
        <Segmented
          label="Columns"
          value={settings.columns}
          onChange={(value) => set('columns', value)}
          options={[
            { value: 'wide', label: 'Wide' },
            { value: 'compact', label: 'Compact' },
          ]}
        />
        <Segmented
          label="Expanded steps"
          value={settings.bands}
          onChange={(value) => set('bands', value)}
          options={[
            { value: 'flat', label: 'Flat' },
            { value: 'nested', label: 'Nested shades' },
          ]}
        />
        <Segmented
          label="Line to note"
          value={settings.separators}
          onChange={(value) => set('separators', value)}
          options={[
            { value: 'divider', label: 'Divider' },
            { value: 'none', label: 'None' },
            { value: 'leaders', label: 'Leaders' },
            { value: 'indent', label: 'Indent math' },
          ]}
        />
        <Segmented
          label="Hairline rules"
          value={settings.rules}
          onChange={(value) => set('rules', value)}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'on', label: 'On' },
          ]}
        />
        <Segmented
          label="Open steps"
          value={settings.expanding}
          onChange={(value) => set('expanding', value)}
          options={[
            { value: 'many', label: 'Any number' },
            { value: 'one', label: 'One per level' },
          ]}
        />
        <Segmented
          label="Focus on the open step"
          value={settings.focus}
          onChange={(value) => set('focus', value)}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'on', label: 'Grey out the rest' },
          ]}
        />
        <Segmented
          label="First substep line"
          value={settings.repeat}
          onChange={(value) => set('repeat', value)}
          options={[
            { value: 'none', label: 'Empty' },
            { value: 'recalled', label: 'Repeat, grey' },
            { value: 'full', label: 'Repeat, full' },
          ]}
        />
      </div>
    </section>
  );
};

export default LayoutSettingsPanel;
