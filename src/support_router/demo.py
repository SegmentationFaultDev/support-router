import gradio as gr
from pydantic import ValidationError

from .api import MAX_TEXT_LENGTH, MIN_TEXT_LENGTH, Ticket, get_router


def route(text):
    try:
        ticket = Ticket(text=text)
    except ValidationError as error:
        raise gr.Error(
            f"Enter {MIN_TEXT_LENGTH}–{MAX_TEXT_LENGTH} characters using English letters, digits, spaces and punctuation"
        ) from error
    return get_router(ticket.model).predict(ticket.text)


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
