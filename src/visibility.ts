import type { ObjectOrType }        from '@itrocks/class-type'
import { decorate }                 from '@itrocks/decorator/property'
import { decoratorOf }              from '@itrocks/decorator/property'
import { parameterProperty }        from '@itrocks/decorator/property'
import type { DecorateCaller }      from '@itrocks/decorator/property'
import { ReflectProperty }          from '@itrocks/reflect'
import { toCssId, toField }         from '@itrocks/rename'
import { CONTINUE }                 from '@itrocks/transformer'
import { EDIT, HTML, LIST, OUTPUT } from '@itrocks/transformer'
import type { Direction, Format }   from '@itrocks/transformer'
import { setPropertyTransformer }   from '@itrocks/transformer'

export type Visibility = 'hidden' | 'invisible' | 'visible'
type Condition         = typeof IF_DEFAULT | typeof IF_EMPTY
type Option            = Condition | Direction | Format

export type VisibilityOptions = {
	actions?:      readonly Direction[],
	exceptInList?: boolean,
	formats?:      readonly Format[],
	when?:         Condition
}

export type VisibilityRule = Readonly<{
	actions:       readonly Direction[],
	exceptInList?: boolean,
	formats:       readonly Format[],
	when?:         Condition
}>

export const IF_DEFAULT = 'if_default'
export const IF_EMPTY   = 'if_empty'

const HIDDEN    = Symbol('hidden')
const INVISIBLE = Symbol('invisible')

function conditionMatches<T extends object>(
	condition: Condition | undefined, target: ObjectOrType<T>, property: keyof T, value: unknown
) {
	if (!condition) return true
	if (condition === IF_EMPTY) {
		return (value == null) || (value === '')
	}
	const defaultValue = new ReflectProperty(target, property).defaultValue
	return (defaultValue !== undefined) && Object.is(value, defaultValue)
}

function decorateVisibility<T extends object>(visibility: 'hidden' | 'invisible', args: [VisibilityOptions] | Option[])
	: DecorateCaller<T>
{
	const options   = visibilityOptions(args)
	const hidden    = visibility === 'hidden'
	const metadata  = hidden ? HIDDEN : INVISIBLE
	const requested = options.formats?.length ? options.formats : ['']
	const formats   = hidden
		? [HTML].filter(format => requested.includes('') || requested.includes(format))
		: [...requested]
	const actions = (options.actions?.length
		? options.actions
		: [EDIT, OUTPUT]
	).filter(action => (action === EDIT) || (action === OUTPUT))
	const rule: VisibilityRule = {
		actions,
		...(options.exceptInList ? { exceptInList: true } : {}),
		formats,
		...(options.when ? { when: options.when } : {})
	}

	return (target, property, index) =>
	{
		const [owner, name] = parameterProperty(target, property, index)
		if (!formats.length || !actions.length) return
		const rules = decoratorOf<readonly VisibilityRule[], T>(owner, name, metadata, [])
		decorate<T>(metadata, [...rules, rule])(owner, name)
		for (const format of formats) {
			for (const action of actions) {
				setPropertyTransformer(
					owner, name, format, action, (value, target, key, data) => {
						if (!conditionMatches(options.when, target, key, value)) return CONTINUE
						return hidden
							? hiddenInput(key, value, data?.prefix)
							: ''
					},
					options.when !== undefined
				)
			}
		}
	}
}

function escapeAttribute(value: unknown)
{
	return String(value)
		.replaceAll('&', '&amp;')
		.replaceAll('"', '&quot;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
}

export function Hidden<T extends object>(...args: [VisibilityOptions] | Option[]): DecorateCaller<T>
{
	return decorateVisibility<T>('hidden', args)
}

export function hiddenOf<T extends object>(target: ObjectOrType<T>, property: keyof T): readonly VisibilityRule[]
{
	return decoratorOf<readonly VisibilityRule[], T>(target, property, HIDDEN, [])
}

function hiddenInput(property: PropertyKey, value: unknown, prefix = '')
{
	if (prefix) prefix += '.'
	const id   = escapeAttribute(prefix + toCssId(property))
	const name = escapeAttribute(prefix + toField(property))
	const text = escapeAttribute(value ?? '')
	return `<input id="${id}" name="${name}" type="hidden" value="${text}">`
}

export function Invisible<T extends object>(...args: [VisibilityOptions] | Option[]): DecorateCaller<T>
{
	return decorateVisibility<T>('invisible', args)
}

export function invisibleOf<T extends object>(target: ObjectOrType<T>, property: keyof T): readonly VisibilityRule[]
{
	return decoratorOf<readonly VisibilityRule[], T>(target, property, INVISIBLE, [])
}

export function visibilityOf<T extends object>(
	target: ObjectOrType<T>, property: keyof T, format: Format, action: Direction
): Visibility
export function visibilityOf<T extends object>(
	target: ObjectOrType<T>, property: keyof T, format: Format, action: Direction, readValue: () => unknown
): Promise<Visibility>
export function visibilityOf<T extends object>(
	target: ObjectOrType<T>, property: keyof T, format: Format, action: Direction, readValue?: () => unknown
): Visibility | Promise<Visibility>
{
	const applies = (rule: VisibilityRule) =>
		rule.actions.includes(action === LIST ? OUTPUT : action)
		&& ((action !== LIST) || !rule.exceptInList)
		&& (rule.formats.includes(format) || rule.formats.includes(''))
	const invisible = invisibleOf(target, property).filter(applies)
	const hidden    = hiddenOf(target, property).filter(applies)
	const fixed: Visibility = invisible.some(rule => !rule.when)
		? 'invisible'
		: (hidden.some(rule => !rule.when) ? 'hidden' : 'visible')
	if (!readValue) return fixed
	if ((fixed === 'invisible') || (!invisible.length && ((fixed === 'hidden') || !hidden.length))) {
		return Promise.resolve(fixed)
	}

	return Promise.resolve().then(readValue).then((value): Visibility => {
		const matches = (rule: VisibilityRule) => conditionMatches(rule.when, target, property, value)
		if (invisible.some(matches)) return 'invisible'
		return hidden.some(matches) ? 'hidden' : 'visible'
	})
}

function visibilityOptions(args: [VisibilityOptions] | Option[]): VisibilityOptions
{
	if (typeof args[0] === 'object') return args[0]
	const options = args as Option[]
	return {
		actions: options.filter(
			option => (option === EDIT) || (option === OUTPUT)
		),
		formats: options.filter(
			option => (option !== EDIT) && (option !== OUTPUT) && (option !== IF_DEFAULT) && (option !== IF_EMPTY)
		),
		when: options.find(
			option => (option === IF_DEFAULT) || (option === IF_EMPTY)
		) as Condition | undefined
	}
}
