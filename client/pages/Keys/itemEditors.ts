import type { FormField } from '@/components/ui/FormModal';
import type { ValueRow } from './valueRows';

/** Request body for POST /keys/:key/items, minus `op`. */
export type ItemBody = Record<string, unknown>;

/**
 * Per-type Item editing config. A type without an entry has no Item actions.
 * Add a type here (plus its backend handler in services/items) and the
 * ValueTable row icons and dialogs pick it up.
 */
export interface ItemEditor {
    /** Noun in dialog titles and toasts. */
    noun: string;
    editFields(row: ValueRow): FormField[];
    /** Form values -> body for op "set", or an error message. */
    editBody(row: ValueRow, values: Record<string, string>): ItemBody | string;
    /** Body for op "remove". */
    removeBody(row: ValueRow): ItemBody;
}

export const ITEM_EDITORS: Record<string, ItemEditor> = {
    hash: {
        noun: 'field',
        editFields: (row) => [
            {
                name: 'field',
                label: 'Field',
                initial: row.id,
                mono: true,
                hint: 'Change the name to rename the field.'
            },
            {
                name: 'value',
                label: 'Value',
                initial: row.value,
                mono: true,
                multiline: true
            }
        ],
        editBody: (row, { field = '', value = '' }) =>
            field === ''
                ? 'Field is required'
                : { field: row.id, newField: field, value },
        removeBody: (row) => ({ field: row.id })
    },
    zset: {
        noun: 'member',
        editFields: (row) => [
            {
                name: 'member',
                label: 'Member',
                initial: row.id,
                mono: true,
                hint: 'Change the name to rename the member; the score is kept.'
            },
            {
                name: 'score',
                label: 'Score',
                initial: row.score ?? '',
                mono: true
            }
        ],
        editBody: (row, { member = '', score = '' }) => {
            if (member === '') return 'Member is required';
            if (score.trim() === '' || !Number.isFinite(Number(score))) {
                return 'Score must be a number';
            }
            return { member: row.id, newMember: member, score: Number(score) };
        },
        removeBody: (row) => ({ member: row.id })
    },
    list: {
        noun: 'item',
        editFields: (row) => [
            {
                name: 'value',
                label: 'Value',
                initial: row.value,
                mono: true,
                multiline: true
            }
        ],
        editBody: (row, { value = '' }) => ({
            index: Number(row.id),
            oldValue: row.value,
            value
        }),
        removeBody: (row) => ({ index: Number(row.id), oldValue: row.value })
    },
    set: {
        noun: 'member',
        editFields: (row) => [
            {
                name: 'value',
                label: 'Member',
                initial: row.value,
                mono: true,
                multiline: true
            }
        ],
        editBody: (row, { value = '' }) =>
            value === '' ? 'Member is required' : { member: row.id, value },
        removeBody: (row) => ({ member: row.id })
    }
};
