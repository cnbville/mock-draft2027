// The "Export to Excel" button (data-export) and what happens after it. The sheets come from ../export.js. The file is made on this
// computer and goes nowhere else.
import { h, icon, toast } from './dom.js';
import { saveFile, tracker } from '../platform.js';
import { workbook, MIME } from '../xlsx.js';

export const exportBtn = (cls = 'ghost') => h`<button type="button" class="btn small ${cls}" data-export title="Saves every row as an Excel file. Numbers and Google Sheets open it too.">${icon('download')}Export to Excel</button>`;

export async function save(name, sheets, what) {
  try {
    const file = await saveFile(name, new Blob([await workbook(sheets)], { type: MIME }), MIME);
    if (file) toast(`Saved ${what} as ${file}${tracker ? '' : ', in your downloads'}.`);
  } catch (e) {
    console.error(e);
    toast('The file could not be made. Try again with fewer rows.');
  }
}
