from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest
from features.admin.room_catalogue import Catalogue, make_router

BASE = '/api/v1/admin/rooms'
DATA = dict(floor=2, number='209', capacity=6, equipment=['Whiteboard'], status='Active')

@pytest.fixture
def setup():
    store = Catalogue()
    app = FastAPI()
    app.include_router(make_router(store))
    return TestClient(app), store

def test_seed(setup):
    c, _ = setup
    assert c.get(BASE).json()[0]['room_id'] == 'R201'

def test_create_edit_delete(setup):
    c, _ = setup
    r = c.post(BASE, json=DATA)
    assert r.status_code == 201
    url = BASE + '/' + r.json()['room_id']
    assert c.put(url, json={**DATA, 'capacity': 8, 'equipment': ['Projector']}).status_code == 200
    assert c.get(url).json()['capacity'] == 8
    assert c.delete(url).status_code == 204
    assert c.get(url).status_code == 404

def test_duplicate(setup):
    c, _ = setup
    assert c.post(BASE, json=DATA).status_code == 201
    assert c.post(BASE, json=DATA).status_code == 409

@pytest.mark.parametrize('change', [{'floor':3}, {'capacity':0}, {'number':' '}, {'status':'Other'}])
def test_validation(setup, change):
    c, _ = setup
    assert c.post(BASE, json={**DATA, **change}).status_code == 422

def test_occupied_delete(setup):
    c, store = setup
    store.occupied.add('R201')
    assert c.delete(BASE+'/R201').status_code == 409
    assert c.get(BASE+'/R201').status_code == 200

def test_lock_unlock(setup):
    c, _ = setup
    url = BASE+'/R209'
    c.post(BASE, json=DATA)
    assert c.put(url, json={**DATA, 'status':'Locked'}).json()['status'] == 'Locked'
    assert c.put(url, json=DATA).json()['status'] == 'Active'

def test_unknown(setup):
    c, _ = setup
    assert c.delete(BASE+'/missing').status_code == 404
