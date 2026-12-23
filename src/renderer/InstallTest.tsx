import { productName } from '../../package.json';
import type { InstallFacts } from '../shared/bridge';
import { describeInstall } from './describe-install';

export function InstallTest({ facts }: { facts: InstallFacts }) {
  const { advice, details } = describeInstall(facts);
  return (
    <main>
      <h1>{productName} is working</h1>
      <p>This is the install test, so there’s nothing to write in yet. The script editor comes next.</p>
      {advice && <p className="advice">{advice}</p>}
      <dl>
        {details.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </main>
  );
}
