import { useState } from 'react';
import { FormModal } from '@/components/ui/FormModal';
import { PencilIcon, TrashIcon } from '@/components/ui/Icons';
import { editItem } from '@/services/apiService';
import { useAppStore } from '@/store/useAppStore';
import { showToast } from '@/utils/toast';
import { ITEM_EDITORS } from './itemEditors';
import type { ValueRow } from './valueRows';

interface Props {
    keyName: string;
    type: string;
    row: ValueRow;
    /** Items in the whole Key; 1 means deleting this one removes the Key. */
    total: number;
    /** undefined: refresh; null: the Key is gone. */
    onChanged: (next?: string | null) => void;
}

const READ_ONLY_TITLE = 'This connection is read-only';

/** Edit and Delete icons for one Item row, with the dialogs they open. */
export function ItemActions({ keyName, type, row, total, onChanged }: Props) {
    const env = useAppStore((s) => s.currentEnvironment) ?? '';
    const readOnly = useAppStore(
        (s) => s.connections.find((c) => c.id === env)?.readOnly ?? false
    );
    const [open, setOpen] = useState<'edit' | 'delete' | null>(null);
    const editor = ITEM_EDITORS[type];
    if (!editor) return null;

    const done = (message: string, gone = false) => {
        showToast(message, 'success');
        onChanged(gone ? null : undefined);
        return undefined;
    };
    const icon = (dialog: 'edit' | 'delete', label: string) => (
        <button
            type="button"
            className="btn xs iconbtn"
            aria-label={`${label} ${editor.noun}`}
            disabled={readOnly}
            title={readOnly ? READ_ONLY_TITLE : label}
            onClick={(e) => {
                e.stopPropagation();
                setOpen(dialog);
            }}
        >
            {dialog === 'edit' ? <PencilIcon /> : <TrashIcon />}
        </button>
    );
    const last = total <= 1;

    return (
        <span className="iactions" onClick={(e) => e.stopPropagation()}>
            {icon('edit', 'Edit')}
            {icon('delete', 'Delete')}
            {open === 'edit' && (
                <FormModal
                    title={`Edit ${editor.noun}`}
                    submitLabel="Save"
                    fields={editor.editFields(row)}
                    onClose={() => setOpen(null)}
                    onSubmit={async (values) => {
                        const body = editor.editBody(row, values);
                        if (typeof body === 'string') return body;
                        await editItem(keyName, 'set', body, env);
                        return done(`Saved ${editor.noun}`);
                    }}
                />
            )}
            {open === 'delete' && (
                <FormModal
                    title={`Delete ${editor.noun}`}
                    submitLabel="Delete"
                    danger
                    message={
                        last
                            ? `This is the last ${editor.noun}: deleting it removes the key ${keyName}.`
                            : `Delete this ${editor.noun}? This cannot be undone.`
                    }
                    onClose={() => setOpen(null)}
                    onSubmit={async () => {
                        await editItem(
                            keyName,
                            'remove',
                            editor.removeBody(row),
                            env
                        );
                        return done(`Deleted ${editor.noun}`, last);
                    }}
                />
            )}
        </span>
    );
}
