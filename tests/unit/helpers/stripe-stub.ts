import { EventEmitter } from "node:events";
import https from "node:https";

export function installStripeHttpStub() {
  const original = https.request.bind(https);
  https.request = ((...args: unknown[]) => {
    const options = (typeof args[0] === "object" && args[0] !== null ? args[0] : {}) as {
      path?: string;
    };
    const callback = args.find((arg) => typeof arg === "function") as
      | ((res: EventEmitter) => void)
      | undefined;
    const req = new EventEmitter() as EventEmitter & {
      setTimeout: (ms: number, cb?: () => void) => unknown;
      destroy: () => void;
      write: () => boolean;
      end: () => void;
    };
    req.setTimeout = () => req;
    req.destroy = () => {};
    req.write = () => true;
    req.end = () => {
      queueMicrotask(() => respond());
    };
    const respond = () => {
      const res = new EventEmitter() as EventEmitter & {
        statusCode: number;
        headers: Record<string, string>;
        setEncoding: () => void;
      };
      res.statusCode = 200;
      res.headers = { "content-type": "application/json", "request-id": "req_test" };
      res.setEncoding = () => {};
      callback?.(res);
      req.emit("response", res);
      const path = options.path || "";
      const payload = path.includes("/v1/checkout/sessions")
        ? {
            id: "cs_test_123",
            object: "checkout.session",
            url: "https://checkout.stripe.test/session",
          }
        : {
            id: "pi_test_123",
            object: "payment_intent",
            client_secret: "pi_test_secret",
            status: "requires_payment_method",
          };
      queueMicrotask(() => {
        res.emit("data", Buffer.from(JSON.stringify(payload)));
        res.emit("end");
      });
    };
    queueMicrotask(() => {
      const socket = new EventEmitter() as EventEmitter & { connecting: boolean };
      socket.connecting = false;
      req.emit("socket", socket);
    });
    return req;
  }) as unknown as typeof https.request;

  return () => {
    https.request = original;
  };
}
