import http from "http";
import {safeParseJSON} from "@emcjs/core/util/json/JSON.js";
import {isURLPath} from "@emcjs/core/util/helper/CheckType.js";
import ReadonlyURL from "./ReadonlyURL.js";
import {resolveRequestBody} from "../utils/helper/Request.js";
import SessionManager from "../utils/manager/SessionManager.js";
import {
    ALLOW_COOKIES_NAME, SESSION_COOKIE_NAME
} from "./consts.js";

function decompileCookie(cookie) {
    const [name, value] = cookie.split("=");
    return {
        name,
        value: decodeURIComponent(value)
    };
}

export default class Request {

    #request;

    #session;

    #isNewSession = false;

    #allowsCookies;

    #method;

    #location;

    #originalPath;

    #internalPath;

    #headers = new Map();

    #cookies = new Map();

    #rawBody;

    #body;

    #data = new Map();

    constructor(request, basePath = "/") {
        if (!(request instanceof http.IncomingMessage)) {
            throw new TypeError("request must be a IncomingMessage");
        }
        this.#request = request;
        this.#method = request.method.toUpperCase();
        this.#prepareHeaders();
        this.#prepareCookies();
        this.#location = new ReadonlyURL(request.url, this.#host);
        this.#originalPath = `/${this.#location.pathname.replace(/(^\/|\/$)/g, "")}`;
        this.#internalPath = this.#originalPath.replace(basePath, "/");
    }

    get #host() {
        return `http://${this.getHeader("host") ?? process.env.HOST ?? "localhost"}`;
    }

    #prepareHeaders() {
        const headerList = this.#request.headers;
        for (const name in headerList) {
            const value = headerList[name];
            this.#headers.set(name.toLowerCase(), value);
        }
    }

    #prepareCookies() {
        let cookieList = this.#headers.get("cookie") ?? [];
        if (!Array.isArray(cookieList)) {
            cookieList = [cookieList];
        }
        for (const cookie of cookieList) {
            const {
                name, value
            } = decompileCookie(cookie);
            this.#cookies.set(name, value);
        }
    }

    get session() {
        if (this.#session == null) {
            const sessionId = this.getCookie(SESSION_COOKIE_NAME);
            if (sessionId != null) {
                this.#session = SessionManager.get(sessionId);
            }
            if (this.#session == null) {
                this.#isNewSession = true;
                this.#session = SessionManager.createSession();
            }
        }
        return this.#session;
    }

    get isNewSession() {
        return this.#isNewSession;
    }

    get allowsCookies() {
        if (this.#allowsCookies == null) {
            const allows = this.getCookie(ALLOW_COOKIES_NAME);
            this.#allowsCookies = allows === true || allows === "true" || allows === 1;
        }
        return this.#allowsCookies;
    }

    get method() {
        return this.#method;
    }

    get location() {
        return this.#location;
    }

    get query() {
        return this.#location.searchParams;
    }

    get originalPath() {
        return this.#originalPath;
    }

    get internalPath() {
        return this.#internalPath;
    }

    get url() {
        return this.#request.url;
    }

    async resolveRawBody() {
        if (this.#rawBody == null) {
            this.#rawBody = await resolveRequestBody(this.#request);
        }
        return this.#rawBody;
    }

    async resolveBody() {
        if (this.#body == null) {
            const rawBody = await this.resolveRawBody();
            const content = rawBody.toString();
            this.#body = safeParseJSON(content) ?? content;
        }
        return this.#body;
    }

    getHeader(name) {
        return this.#headers.get(name.toString().toLowerCase());
    }

    getCookie(name) {
        return this.#cookies.get(name);
    }

    getSession() {
        const sessionId = this.getCookie(SESSION_COOKIE_NAME);
        return SessionManager.get(sessionId);
    }

    redirectInternal(internalPath) {
        if (!isURLPath(internalPath)) {
            throw new Error(`internalPath does not resemble a path: "${internalPath}"`);
        }
        const newRequest = new Request(this.#request);
        newRequest.#internalPath = internalPath;
        return newRequest;
    }

    setData(name, value) {
        this.#data.set(name, value);
    }

    getData(name) {
        this.#data.get(name);
    }

}
