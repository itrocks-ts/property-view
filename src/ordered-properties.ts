import { ReflectClass }    from '@itrocks/reflect'
import { ReflectProperty } from '@itrocks/reflect'
import type { Direction }  from '@itrocks/transformer'
import { HTML }            from '@itrocks/transformer'
import { displayOrderOf }  from './display-order'
import { visibilityOf }    from './visibility'

class OrderedPropertiesReflectClass<T extends object> extends ReflectClass<T>
{

	orderedProperties()
	{
		const displayOrder  = displayOrderOf(this.type)
		const propertyNames = this.propertyNames
		return [...new Set([...displayOrder, ...propertyNames])]
			.map(propertyName => new ReflectProperty(this, propertyName))
	}

	async visibleProperties(action: Direction)
	{
		const target     = this.object ?? this.type
		const properties = this.orderedProperties()
		const visibility = await Promise.all(
			properties.map(property => visibilityOf(target, property.name, HTML, action, () => property.value))
		)
		return properties.filter((_, index) => visibility[index] !== 'invisible')
	}

}

export function initOrderedProperties()
{
	// @ts-ignore Being added, for use into templates (without type checking)
	ReflectClass.prototype.orderedProperties = OrderedPropertiesReflectClass.prototype.orderedProperties
	// @ts-ignore Being added, for use into templates (without type checking)
	ReflectClass.prototype.visibleProperties = OrderedPropertiesReflectClass.prototype.visibleProperties
}
