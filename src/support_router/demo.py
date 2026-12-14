import gradio as gr

from .api import get_router


def route(text):
    if not text or len(text.strip()) < 3 or len(text) > 4000:
        raise gr.Error("Enter 3–4000 characters")
    return get_router().predict(text.strip())


with gr.Blocks(title="Support Router") as demo:
    gr.Markdown(
        "# Support Router\nEnglish banking request → intent → queue. Low confidence → manual review."
    )
    text = gr.Textbox(label="Support request", value="My card was stolen. How can I block it?")
    output = gr.JSON(label="Routing result")
    gr.Button("Route request", variant="primary").click(route, text, output)
    gr.Examples(
        [
            "My card was stolen. How can I block it?",
            "My bank transfer has not arrived yet",
            "How do I change my personal details?",
        ],
        text,
    )
    gr.Markdown("Demo only. Do not enter real card numbers or personal information.")

if __name__ == "__main__":
    demo.launch(server_name="127.0.0.1", share=False)
