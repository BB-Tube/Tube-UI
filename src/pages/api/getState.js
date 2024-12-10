export async function GET() {

    try {
        const local_state = JSON.parse(fs.readFileSync('public/state.json', 'utf8'));
        const state = local_state["state"];
        console.log(local_state["state_counter"]);

        return new Response(JSON.stringify({
            state
        }), {
            status: 200
        })
    } catch (e) {
        return new Response(e, { status: 500 });
    }
    
    

}