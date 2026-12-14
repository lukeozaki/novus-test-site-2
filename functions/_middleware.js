// Cloudflare Pages middleware: HTTP Basic auth in front of every request to the site.
//
// The credentials are read from two environment variables on the Pages project:
//   BASIC_AUTH_USER / BASIC_AUTH_PASS
// If either is missing, every request is refused, so a deployment without them is never left open.

const REALM = 'Novus Test Site';
const encoder = new TextEncoder();

function unauthorized() {
	return new Response('Authentication required.', {
		status: 401,
		headers: {
			'WWW-Authenticate': `Basic realm="${REALM}", charset="UTF-8"`,
			'Cache-Control': 'no-store'
		}
	});
}

// Compares in constant time, so a wrong guess does not reveal how much of it matched.
async function matches(given, expected) {
	const [a, b] = await Promise.all([
		crypto.subtle.digest('SHA-256', encoder.encode(given)),
		crypto.subtle.digest('SHA-256', encoder.encode(expected))
	]);
	const x = new Uint8Array(a);
	const y = new Uint8Array(b);
	let difference = 0;

	for (let i = 0; i < x.length; i++) {
		difference |= x[i] ^ y[i];
	}

	return difference === 0;
}

function readCredentials(request) {
	const [scheme, encoded] = (request.headers.get('Authorization') || '').split(' ');

	if (!scheme || scheme.toLowerCase() !== 'basic' || !encoded) {
		return null;
	}

	let decoded;

	try {
		decoded = new TextDecoder().decode(Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)));
	} catch (error) {
		return null;
	}

	const separator = decoded.indexOf(':');

	if (separator < 0) {
		return null;
	}

	return { user: decoded.slice(0, separator), pass: decoded.slice(separator + 1) };
}

export async function onRequest(context) {
	const { request, env, next } = context;

	if (!env.BASIC_AUTH_USER || !env.BASIC_AUTH_PASS) {
		return new Response('Basic auth is not configured for this deployment.', { status: 503 });
	}

	const credentials = readCredentials(request);

	if (!credentials) {
		return unauthorized();
	}

	const userOk = await matches(credentials.user, env.BASIC_AUTH_USER);
	const passOk = await matches(credentials.pass, env.BASIC_AUTH_PASS);

	if (!userOk || !passOk) {
		return unauthorized();
	}

	return next();
}
