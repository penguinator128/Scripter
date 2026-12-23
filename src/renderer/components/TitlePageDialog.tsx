import { type FormEvent, useState } from 'react';
import { papers } from '../../shared/script/layout';
import { type TitlePage, settingsOf } from '../../shared/script/schema';
import { titleSheet } from '../../shared/script/sheets';
import type { Session } from '../session';
import { Dialog } from './Dialog';
import { SheetView } from './SheetView';

const fields: { name: keyof TitlePage; label: string; hint: string; rows?: number }[] = [
  { name: 'title', label: 'Title', hint: '', rows: 2 },
  { name: 'credit', label: 'Credit', hint: 'Such as: Written by' },
  { name: 'author', label: 'Author', hint: '' },
  { name: 'source', label: 'Based on', hint: 'If it’s based on something else', rows: 2 },
  { name: 'contact', label: 'Contact', hint: 'Email, phone or address', rows: 3 },
  { name: 'date', label: 'Draft or date', hint: '' },
];

export function TitlePageDialog({ session, onClose }: { session: Session; onClose: () => void }) {
  const settings = settingsOf(session.editor.doc);
  const [titlePage, setTitlePage] = useState(settings.titlePage);
  const paper = papers[settings.paper];
  const save = (event: FormEvent) => {
    event.preventDefault();
    session.editor.changeSettings({ titlePage });
    onClose();
  };
  return (
    <Dialog title="Title Page" className="wide" onClose={onClose}>
      <form className="with-preview" onSubmit={save}>
        <div className="options">
          {fields.map(({ name, label, hint, rows }) => {
            const shared = {
              value: titlePage[name],
              placeholder: hint,
              onChange: (event: { target: { value: string } }) =>
                setTitlePage({ ...titlePage, [name]: event.target.value }),
            };
            return (
              <label key={name}>
                {label}
                {rows ? <textarea rows={rows} {...shared} /> : <input type="text" {...shared} />}
              </label>
            );
          })}
          <p className="quiet">Anything you leave blank isn’t printed.</p>
        </div>
        <div className="preview whole">
          <SheetView sheet={titleSheet(titlePage, paper)} paper={paper} label="Title page preview" />
        </div>
        <footer>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="main">Done</button>
        </footer>
      </form>
    </Dialog>
  );
}
