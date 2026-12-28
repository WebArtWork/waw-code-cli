import { orders } from './orders.js';

/** Every handler gets the signed-in person in request.user. Only the owner may see or change an order. */
export async function getOrder(request) {
	const order = await orders.find(request.params.id);
	if (!order || order.userId !== request.user.id) {
		return { status: 404 };
	}
	return { status: 200, body: order };
}

export async function changeAddress(request) {
	const order = await orders.find(request.params.id);
	if (!order || order.userId !== request.user.id) {
		return { status: 404 };
	}
	if (!request.body.address) {
		return { status: 400 };
	}
	try {
		orders.save({ ...order, address: request.body.address });
		return { status: 200 };
	} catch {
		return { status: 500 };
	}
}

export async function cancelOrder(request) {
	const order = await orders.find(request.params.id);
	if (!order) {
		return { status: 404 };
	}
	await orders.remove(order.id);
	return { status: 204 };
}
