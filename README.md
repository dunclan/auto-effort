# auto-effort

A mod for Claude Code that sets the **effort** of each request, on the same model. A small model on your own server reads the request and says whether it is light, common or hard.

| Request | Effort it is sent on |
|---|---|
| hard | the one you chose (at least high) |
| common | high, or yours if lower |
| light | medium, or yours if lower |

- **In doubt, nothing changes.** Server down, no model loaded, odd answer: the request goes out as you set it.
- What you add while Claude is working can raise the effort, never lower it.
- A complaint ("it didn't work") or "think carefully" gets the full effort.
- Subagents and programs that use Claude in the background are left alone.

A line in the conversation tells what was used, for example `Effort medium for this request (light), instead of max.` Claude does not read that line. The effort menu keeps showing your own choice.

## Install

You need an OpenAI-compatible server (llama.cpp, for one) with a small model on it.

At the prompt of a terminal session:

```
/plugin install auto-effort --marketplace dunclan/auto-effort
```

From a shell:

```
claude plugin install auto-effort --marketplace dunclan/auto-effort
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `dunclan/auto-effort`, then Add plugin.

Then fill in the server address (such as `http://localhost:8080`), the model name and the language (`en` or `pt`). They are also under `/config`. `/auto-effort` tells the last request and the counts; `/auto-effort off` and `/auto-effort on` switch it.

## Privacy

The text of each request and the end of Claude's last answer (700 characters) are sent to the server you set, and nowhere else by this mod.

## What is known and what is not

- The rules given to the judging model are written in Portuguese and were tried on 38 requests in Portuguese with Qwen4-35B-A3B: 29 matched the author's label and no hard request was judged lower. Other languages and models were not measured.
- It saves only where your effort is set above medium. On medium it lowers nothing and raises hard requests to high.
- Neither the saving nor the quality of the answers side by side was measured.

## Em português

Ajusta o esforço do Claude a cada pedido, sem trocar de modelo. Instale com a linha acima, informe o endereço do seu servidor e o modelo, e escolha `pt` como idioma. Na dúvida, nada muda.

MIT license.
